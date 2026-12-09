from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect

from app.auth.email import InMemoryEmailDelivery
from app.auth.models import AuthRateLimitBucket
from app.auth.security import utc_now
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_db_engine
from app.main import create_app
from app.rooms.models import RoomDiscoveryMapping, RoomJoinCode, RoomMembership


@pytest.fixture
def room_api():
    engine = get_db_engine()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    delivery = InMemoryEmailDelivery()
    app = create_app(get_settings(), email_delivery=delivery)
    client = TestClient(app, raise_server_exceptions=False)
    try:
        yield client, delivery, engine, app
    finally:
        client.close()
        Base.metadata.drop_all(engine)


def _create_user(
    client: TestClient,
    delivery: InMemoryEmailDelivery,
    email: str,
) -> tuple[UUID, dict[str, str]]:
    password = "room-test-password"
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password},
    )
    assert registered.status_code == 201, registered.text
    challenge = registered.json()
    verified = client.post(
        "/api/v1/auth/email/verify",
        json={
            "email": email,
            "challengeId": challenge["challengeId"],
            "code": delivery.messages[-1].code,
        },
    )
    assert verified.status_code == 200, verified.text
    logged_in = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert logged_in.status_code == 200, logged_in.text
    return UUID(verified.json()["id"]), {
        "Authorization": f"Bearer {logged_in.json()['accessToken']}"
    }


def _create_room(
    client: TestClient,
    headers: dict[str, str],
    *,
    name: str = "Room integration",
    **fields,
) -> dict:
    response = client.post(
        "/api/v1/rooms",
        headers=headers,
        json={"name": name, "operationId": str(uuid4()), **fields},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _invitation(
    client: TestClient,
    room_id: str,
    host_headers: dict[str, str],
    invitee_id: UUID,
    revision: str,
) -> dict:
    response = client.post(
        f"/api/v1/rooms/{room_id}/invitations",
        headers=host_headers,
        json={
            "expectedRevision": revision,
            "operationId": str(uuid4()),
            "inviteeAccountId": str(invitee_id),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _respond(
    client: TestClient,
    invitation_id: str,
    headers: dict[str, str],
    response: str = "accepted",
):
    return client.post(
        f"/api/v1/rooms/invitations/{invitation_id}/respond",
        headers=headers,
        json={"response": response},
    )


def test_public_discovery_visitor_join_leave_and_host_permissions(room_api) -> None:
    client, delivery, _engine, _app = room_api
    host_id, host_headers = _create_user(
        client, delivery, "room-public-host@example.com"
    )
    visitor_id, visitor_headers = _create_user(
        client, delivery, "room-public-visitor@example.com"
    )
    room = _create_room(client, host_headers)

    assert room["hostAccountId"] == str(host_id)
    assert room["visibility"] == "public"
    assert room["voteEligibility"] == "everyone"
    assert room["viewerRole"] == "host"
    assert room["participantsCount"] == 1
    assert room["permissions"]["canManage"] is True
    assert room["participants"][0]["role"] == "host"

    listed = client.get("/api/v1/rooms?q=integration", headers=visitor_headers)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()["items"]] == [room["id"]]
    snapshot = client.get(f"/api/v1/rooms/{room['id']}", headers=visitor_headers)
    assert snapshot.status_code == 200
    assert snapshot.json()["viewerRole"] == "visitor"
    assert snapshot.json()["participantsCount"] == 1
    assert snapshot.json()["permissions"]["canVote"] is False
    assert snapshot.json()["permissions"]["canJoin"] is True

    joined = client.post(
        f"/api/v1/rooms/{room['id']}/join",
        headers=visitor_headers,
        json={"expectedRevision": "1", "operationId": str(uuid4())},
    )
    assert joined.status_code == 200, joined.text
    assert joined.json()["viewerRole"] == "member"
    assert joined.json()["participantsCount"] == 2
    assert joined.json()["permissions"]["canLeave"] is True
    assert joined.json()["permissions"]["canVote"] is True

    left = client.post(
        f"/api/v1/rooms/{room['id']}/leave",
        headers=visitor_headers,
        json={
            "expectedRevision": joined.json()["revision"],
            "operationId": str(uuid4()),
        },
    )
    assert left.status_code == 200, left.text
    assert left.json()["viewerRole"] == "visitor"
    assert left.json()["participantsCount"] == 1
    assert left.json()["permissions"]["canVote"] is False
    host_leave = client.post(
        f"/api/v1/rooms/{room['id']}/leave",
        headers=host_headers,
        json={"expectedRevision": left.json()["revision"], "operationId": str(uuid4())},
    )
    assert host_leave.status_code == 409
    assert host_leave.json()["error"]["code"] == "HOST_CANNOT_LEAVE"

    updated = client.patch(
        f"/api/v1/rooms/{room['id']}",
        headers=host_headers,
        json={
            "expectedRevision": left.json()["revision"],
            "operationId": str(uuid4()),
            "name": "Renamed public room",
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "Renamed public room"
    unauthorized_update = client.patch(
        f"/api/v1/rooms/{room['id']}",
        headers=visitor_headers,
        json={
            "expectedRevision": updated.json()["revision"],
            "operationId": str(uuid4()),
            "name": "Unauthorized edit",
        },
    )
    assert unauthorized_update.status_code == 403


def test_room_genre_catalog_filter_and_room_activity_history(room_api) -> None:
    client, delivery, _engine, _app = room_api
    host_id, host_headers = _create_user(
        client, delivery, "room-genre-host@example.com"
    )
    guest_id, guest_headers = _create_user(
        client, delivery, "room-genre-guest@example.com"
    )
    stranger_id, stranger_headers = _create_user(
        client, delivery, "room-genre-stranger@example.com"
    )

    genres = client.get("/api/v1/rooms/genres", headers=host_headers)
    assert genres.status_code == 200
    assert genres.json()["items"]
    genre = genres.json()["items"][0]

    tagged = _create_room(
        client,
        host_headers,
        name="Tagged room",
        genre=genre,
    )
    untagged = _create_room(client, host_headers, name="Untagged room")
    assert tagged["genre"] == genre
    assert untagged["genre"] is None

    filtered = client.get(
        f"/api/v1/rooms?genre={genre}",
        headers=guest_headers,
    )
    assert filtered.status_code == 200
    assert [item["id"] for item in filtered.json()["items"]] == [tagged["id"]]
    mapping = client.post(
        f"/api/v1/rooms/{tagged['id']}/discovery",
        headers=host_headers,
    )
    assert mapping.status_code == 200
    discovered = client.get(
        f"/api/v1/rooms/discovery/{mapping.json()['identifier']}",
        headers=guest_headers,
    )
    assert discovered.status_code == 200
    assert discovered.json()["genre"] == genre
    invalid_genre = client.post(
        "/api/v1/rooms",
        headers=host_headers,
        json={
            "name": "Invalid genre room",
            "genre": "not-in-the-catalog",
            "operationId": str(uuid4()),
        },
    )
    assert invalid_genre.status_code == 422
    assert invalid_genre.json()["error"]["code"] == "INVALID_ROOM_GENRE"

    joined = client.post(
        f"/api/v1/rooms/{tagged['id']}/join",
        headers=guest_headers,
        json={"expectedRevision": tagged["revision"], "operationId": str(uuid4())},
    )
    assert joined.status_code == 200
    updated = client.patch(
        f"/api/v1/rooms/{tagged['id']}",
        headers=host_headers,
        json={
            "expectedRevision": joined.json()["revision"],
            "operationId": str(uuid4()),
            "description": "Updated description",
        },
    )
    assert updated.status_code == 200

    first_page = client.get(
        f"/api/v1/rooms/{tagged['id']}/activity?limit=2",
        headers=guest_headers,
    )
    assert first_page.status_code == 200
    first = first_page.json()
    assert [event["type"] for event in first["items"]] == [
        "room.updated",
        "room.member.joined",
    ]
    assert first["items"][0]["actorAccountId"] == str(host_id)
    assert first["nextCursor"] is not None
    second_page = client.get(
        f"/api/v1/rooms/{tagged['id']}/activity?beforeRevision={first['nextCursor']}",
        headers=guest_headers,
    )
    assert second_page.status_code == 200
    assert [event["type"] for event in second_page.json()["items"]] == [
        "room.created"
    ]
    assert second_page.json()["items"][0]["actorAccountId"] == str(host_id)

    private_room = _create_room(
        client,
        host_headers,
        name="Private history",
        visibility="private",
    )
    denied = client.get(
        f"/api/v1/rooms/{private_room['id']}/activity",
        headers=stranger_headers,
    )
    assert stranger_id != guest_id
    assert denied.status_code == 404


def test_private_room_invite_access_search_counts_and_revocation(room_api) -> None:
    client, delivery, engine, _app = room_api
    host_id, host_headers = _create_user(
        client, delivery, "room-private-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "room-private-invitee@example.com"
    )
    stranger_id, stranger_headers = _create_user(
        client, delivery, "room-private-stranger@example.com"
    )
    room = _create_room(
        client,
        host_headers,
        name="Private access fixture",
        visibility="private",
    )
    room_id = room["id"]

    assert client.get(f"/api/v1/rooms/{room_id}", headers=stranger_headers).status_code == 404
    assert client.get(
        f"/api/v1/rooms/{room_id}/participants", headers=stranger_headers
    ).status_code == 404
    private_search = client.get(
        "/api/v1/rooms?q=private+access", headers=stranger_headers
    )
    assert private_search.status_code == 200
    assert private_search.json()["items"] == []

    invitation = _invitation(client, room_id, host_headers, invitee_id, "1")
    outgoing = client.get(
        f"/api/v1/rooms/{room_id}/invitations",
        headers=host_headers,
    )
    assert outgoing.status_code == 200
    assert outgoing.json()["items"][0]["id"] == invitation["id"]
    assert outgoing.json()["items"][0]["inviteeAccountId"] == str(invitee_id)
    assert client.get(
        f"/api/v1/rooms/{room_id}/invitations",
        headers=invitee_headers,
    ).status_code == 404
    assert client.get(
        f"/api/v1/rooms/{room_id}/invitations",
        headers=stranger_headers,
    ).status_code == 404
    pending = client.get(f"/api/v1/rooms/{room_id}", headers=invitee_headers)
    assert pending.status_code == 404
    assert client.get("/api/v1/rooms/invitations", headers=invitee_headers).json()[
        "items"
    ][0]["id"] == invitation["id"]
    invitee_notifications = client.get(
        "/api/v1/notifications", headers=invitee_headers
    ).json()["items"]
    invitation_notification = next(
        item
        for item in invitee_notifications
        if item["details"]
        and item["details"].get("invitationId") == invitation["id"]
    )
    assert invitation_notification["details"]["invitationStatus"] == "pending"
    assert invitation_notification["action"] == {
        "type": "room_invitation", "id": invitation["id"], "status": "pending"
    }
    assert _respond(client, invitation["id"], stranger_headers).status_code == 404

    with client.websocket_connect(
        f"/api/v1/rooms/{room_id}/events?afterRevision=2",
        headers=host_headers,
    ) as websocket:
        accepted = _respond(client, invitation["id"], invitee_headers)
        assert accepted.status_code == 200, accepted.text
        invitation_event = websocket.receive_json()
        assert invitation_event["type"] == "room.invitation.updated"
        assert invitation_event["revision"] == "3"
        assert invitation_event["payload"] == {"change": "invitation"}
        membership_event = websocket.receive_json()
        assert membership_event["type"] == "room.member.joined"
        assert membership_event["revision"] == "4"
        assert membership_event["payload"] == {"change": "participants"}
    host_notifications = client.get(
        "/api/v1/notifications", headers=host_headers
    ).json()["items"]
    accepted_notification = next(
        item
        for item in host_notifications
        if item["details"]
        and item["details"].get("invitationId") == invitation["id"]
    )
    assert accepted_notification["details"]["invitationStatus"] == "accepted"
    assert accepted_notification["action"]["status"] == "accepted"
    invitee_room = client.get(f"/api/v1/rooms/{room_id}", headers=invitee_headers)
    assert invitee_room.status_code == 200
    assert invitee_room.json()["viewerRole"] == "member"
    assert invitee_room.json()["participantsCount"] == 2
    assert invitee_room.json()["permissions"]["canJoin"] is False
    assert invitee_room.json()["permissions"]["canLeave"] is True
    assert invitee_room.json()["permissions"]["canVote"] is True
    assert str(invitee_id) in {
        participant["accountId"]
        for participant in invitee_room.json()["participants"]
    }
    invitee_search = client.get(
        "/api/v1/rooms?q=private+access", headers=invitee_headers
    )
    assert [item["id"] for item in invitee_search.json()["items"]] == [room_id]

    with client.websocket_connect(
        f"/api/v1/rooms/{room_id}/events?afterRevision=4",
        headers=host_headers,
    ) as websocket:
        revoked = client.delete(
            f"/api/v1/rooms/{room_id}/invitations/{invitation['id']}",
            headers=host_headers,
        )
        invitation_event = websocket.receive_json()
        assert invitation_event["type"] == "room.invitation.updated"
        assert invitation_event["revision"] == "5"
        assert invitation_event["payload"] == {"change": "invitation"}
        membership_event = websocket.receive_json()
        assert membership_event["type"] == "room.member.left"
        assert membership_event["revision"] == "6"
        assert membership_event["payload"] == {"change": "participants"}
    assert revoked.status_code == 200
    assert client.get(f"/api/v1/rooms/{room_id}", headers=invitee_headers).status_code == 404
    assert client.get(f"/api/v1/rooms/{room_id}", headers=stranger_headers).status_code == 404
    assert UUID(revoked.json()["inviteeAccountId"]) == invitee_id
    assert UUID(revoked.json()["inviterAccountId"]) == host_id
    revoked_notification = next(
        item
        for item in client.get(
            "/api/v1/notifications", headers=invitee_headers
        ).json()["items"]
        if item["details"]
        and item["details"].get("invitationId") == invitation["id"]
    )
    assert revoked_notification["details"]["invitationStatus"] == "revoked"
    assert revoked_notification["action"]["status"] == "revoked"
    host_room_after_revoke = client.get(
        f"/api/v1/rooms/{room_id}", headers=host_headers
    )
    assert host_room_after_revoke.json()["participantsCount"] == 1
    with Session(engine) as db:
        assert db.scalar(
            select(RoomMembership.id).where(
                RoomMembership.room_id == UUID(room_id),
                RoomMembership.account_id == invitee_id,
            )
        ) is None

    current_room = client.get(f"/api/v1/rooms/{room_id}", headers=host_headers)
    declined_invitation = _invitation(
        client,
        room_id,
        host_headers,
        stranger_id,
        current_room.json()["revision"],
    )
    declined = _respond(
        client,
        declined_invitation["id"],
        stranger_headers,
        "declined",
    )
    assert declined.status_code == 200
    room_after_decline = client.get(
        f"/api/v1/rooms/{room_id}", headers=host_headers
    )
    repeated_decline = _respond(
        client,
        declined_invitation["id"],
        stranger_headers,
        "declined",
    )
    assert repeated_decline.status_code == 200, repeated_decline.text
    assert client.get(
        f"/api/v1/rooms/{room_id}", headers=host_headers
    ).json()["revision"] == room_after_decline.json()["revision"]
    with Session(engine) as db:
        assert db.scalar(
            select(RoomMembership.id).where(
                RoomMembership.room_id == UUID(room_id),
                RoomMembership.account_id == stranger_id,
            )
        ) is None
    decline_notification = next(
        item
        for item in client.get(
            "/api/v1/notifications", headers=host_headers
        ).json()["items"]
        if item["details"]
        and item["details"].get("invitationId") == declined_invitation["id"]
    )
    assert decline_notification["details"]["invitationStatus"] == "declined"
    assert decline_notification["action"]["status"] == "declined"

    transitioning = _create_room(
        client, host_headers, name="Visibility transition"
    )
    public_join = client.post(
        f"/api/v1/rooms/{transitioning['id']}/join",
        headers=stranger_headers,
        json={"expectedRevision": "1", "operationId": str(uuid4())},
    )
    assert public_join.status_code == 200
    made_private = client.patch(
        f"/api/v1/rooms/{transitioning['id']}",
        headers=host_headers,
        json={
            "expectedRevision": public_join.json()["revision"],
            "operationId": str(uuid4()),
            "visibility": "private",
        },
    )
    assert made_private.status_code == 200
    assert made_private.json()["participantsCount"] == 1
    assert client.get(
        f"/api/v1/rooms/{transitioning['id']}", headers=stranger_headers
    ).status_code == 404


def test_accepting_public_invitation_for_existing_member_does_not_duplicate_membership(
    room_api,
) -> None:
    client, delivery, engine, _app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-invite-existing-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "room-invite-existing-member@example.com"
    )
    room = _create_room(client, host_headers, name="Already joined invite")
    room_id = room["id"]

    joined = client.post(
        f"/api/v1/rooms/{room_id}/join",
        headers=invitee_headers,
        json={"expectedRevision": "1", "operationId": str(uuid4())},
    )
    assert joined.status_code == 200, joined.text
    invitation = _invitation(
        client,
        room_id,
        host_headers,
        invitee_id,
        joined.json()["revision"],
    )

    accepted = _respond(client, invitation["id"], invitee_headers)
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    after_accept = client.get(f"/api/v1/rooms/{room_id}", headers=invitee_headers)
    assert after_accept.status_code == 200
    assert after_accept.json()["viewerRole"] == "member"
    assert after_accept.json()["participantsCount"] == 2
    assert after_accept.json()["permissions"]["canJoin"] is False

    repeated = _respond(client, invitation["id"], invitee_headers)
    assert repeated.status_code == 200, repeated.text
    after_repeat = client.get(f"/api/v1/rooms/{room_id}", headers=invitee_headers)
    assert after_repeat.json()["revision"] == after_accept.json()["revision"]
    assert after_repeat.json()["participantsCount"] == 2
    with Session(engine) as db:
        assert len(
            db.scalars(
                select(RoomMembership).where(
                    RoomMembership.room_id == UUID(room_id),
                    RoomMembership.account_id == invitee_id,
                )
            ).all()
        ) == 1


def test_concurrent_accept_responses_create_one_membership_and_join_event(room_api) -> None:
    client, delivery, engine, app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-invite-race-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "room-invite-race-member@example.com"
    )
    room = _create_room(client, host_headers, name="Concurrent invite accept")
    invitation = _invitation(
        client, room["id"], host_headers, invitee_id, "1"
    )

    def accept() -> tuple[int, dict]:
        with TestClient(app, raise_server_exceptions=False) as concurrent_client:
            response = _respond(
                concurrent_client, invitation["id"], invitee_headers
            )
        return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _index: accept(), range(2)))
    assert [status for status, _body in results] == [200, 200]
    assert all(body["status"] == "accepted" for _status, body in results)

    snapshot = client.get(
        f"/api/v1/rooms/{room['id']}", headers=invitee_headers
    )
    assert snapshot.status_code == 200
    assert snapshot.json()["viewerRole"] == "member"
    assert snapshot.json()["participantsCount"] == 2
    events = client.get(
        f"/api/v1/rooms/{room['id']}/activity?limit=50", headers=host_headers
    )
    assert events.status_code == 200
    event_types = [item["type"] for item in events.json()["items"]]
    assert event_types.count("room.member.joined") == 1
    assert event_types.count("room.invitation.updated") == 2
    detail = client.get(
        f"/api/v1/rooms/{room['id']}/participants", headers=invitee_headers
    )
    assert detail.status_code == 200
    assert detail.json()["viewerRole"] == "member"
    assert detail.json()["participantsCount"] == 2
    assert detail.json()["permissions"]["canJoin"] is False
    assert detail.json()["permissions"]["canLeave"] is True
    assert detail.json()["permissions"]["canVote"] is True
    assert str(invitee_id) in {
        participant["accountId"] for participant in detail.json()["participants"]
    }
    with Session(engine) as db:
        memberships = db.scalars(
            select(RoomMembership).where(
                RoomMembership.room_id == UUID(room["id"]),
                RoomMembership.account_id == invitee_id,
            )
        ).all()
        assert len(memberships) == 1


def test_pending_invitation_cannot_be_accepted_after_room_ends(room_api) -> None:
    client, delivery, engine, _app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-invite-ended-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "room-invite-ended-member@example.com"
    )
    room = _create_room(client, host_headers, name="Ended invited room")
    invitation = _invitation(client, room["id"], host_headers, invitee_id, "1")
    ended = client.post(
        f"/api/v1/rooms/{room['id']}/end",
        headers=host_headers,
        json={"expectedRevision": "2", "operationId": str(uuid4())},
    )
    assert ended.status_code == 200, ended.text

    response = _respond(client, invitation["id"], invitee_headers)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "ROOM_ENDED"
    with Session(engine) as db:
        assert db.scalar(
            select(RoomMembership.id).where(
                RoomMembership.room_id == UUID(room["id"]),
                RoomMembership.account_id == invitee_id,
            )
        ) is None


def test_private_join_code_rotation_expiry_replay_and_throttling(room_api) -> None:
    client, delivery, engine, _app = room_api
    host_id, host_headers = _create_user(
        client, delivery, "room-code-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "room-code-invitee@example.com"
    )
    _stranger_id, stranger_headers = _create_user(
        client, delivery, "room-code-stranger@example.com"
    )
    room = _create_room(
        client, host_headers, name="Code room", visibility="private"
    )
    invitation = _invitation(client, room["id"], host_headers, invitee_id, "1")
    accepted = _respond(client, invitation["id"], invitee_headers)
    assert accepted.status_code == 200
    code = client.post(
        f"/api/v1/rooms/{room['id']}/join-code", headers=host_headers
    )
    assert code.status_code == 200, code.text
    first_code = code.json()["code"]
    assert len(first_code) == 6
    assert set(first_code) <= set("23456789ABCDEFGHJKLMNPQRSTUVWXYZ")
    assert code.json()["expiresAt"]

    unauthorized = client.post(
        "/api/v1/rooms/join-by-code",
        headers=stranger_headers,
        json={"code": first_code},
    )
    assert unauthorized.status_code == 404
    assert unauthorized.json()["error"]["code"] == "NOT_FOUND"

    success = client.post(
        "/api/v1/rooms/join-by-code",
        headers=invitee_headers,
        json={"code": first_code},
    )
    assert success.status_code == 200, success.text
    replay = client.post(
        "/api/v1/rooms/join-by-code",
        headers=invitee_headers,
        json={"code": first_code},
    )
    assert replay.status_code == 200
    assert replay.json()["room"]["participantsCount"] == 2

    second = client.post(
        f"/api/v1/rooms/{room['id']}/join-code", headers=host_headers
    )
    assert second.status_code == 200
    assert second.json()["code"] != first_code
    old_code = client.post(
        "/api/v1/rooms/join-by-code",
        headers=invitee_headers,
        json={"code": first_code},
    )
    assert old_code.status_code == 404

    with Session(engine) as db:
        code_row = db.scalar(
            select(RoomJoinCode).where(RoomJoinCode.room_id == UUID(room["id"]))
        )
        assert code_row is not None
        code_row.created_at = utc_now() - timedelta(days=2)
        code_row.expires_at = utc_now() - timedelta(seconds=1)
        db.commit()
    expired = client.post(
        "/api/v1/rooms/join-by-code",
        headers=invitee_headers,
        json={"code": second.json()["code"]},
    )
    assert expired.status_code == 404

    revoked_code = client.post(
        f"/api/v1/rooms/{room['id']}/join-code", headers=host_headers
    )
    assert revoked_code.status_code == 200
    revoked = client.delete(
        f"/api/v1/rooms/{room['id']}/join-code", headers=host_headers
    )
    assert revoked.status_code == 204
    after_revoke = client.post(
        "/api/v1/rooms/join-by-code",
        headers=invitee_headers,
        json={"code": revoked_code.json()["code"]},
    )
    assert after_revoke.status_code == 404

    with Session(engine) as db:
        db.execute(delete(AuthRateLimitBucket))
        db.commit()
    # The first five failed attempts receive the same generic invalid-code result.
    for _ in range(5):
        response = client.post(
            "/api/v1/rooms/join-by-code",
            headers=invitee_headers,
            json={"code": "222222"},
        )
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"
    throttled = client.post(
        "/api/v1/rooms/join-by-code",
        headers=invitee_headers,
        json={"code": "222222"},
    )
    assert throttled.status_code == 429
    assert throttled.json()["error"]["code"] == "RATE_LIMITED"
    assert host_id != invitee_id


def test_invitees_only_vote_policy_requires_license_and_is_not_visibility(room_api) -> None:
    client, delivery, _engine, _app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-policy-host@example.com"
    )
    forbidden = client.post(
        "/api/v1/rooms",
        headers=host_headers,
        json={
            "name": "Licensed policy",
            "visibility": "public",
            "voteEligibility": "invitees",
            "operationId": str(uuid4()),
        },
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "LICENSE_REQUIRED"


def test_room_end_is_terminal_and_host_only(room_api) -> None:
    client, delivery, _engine, _app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-end-host@example.com"
    )
    _visitor_id, visitor_headers = _create_user(
        client, delivery, "room-end-visitor@example.com"
    )
    room = _create_room(client, host_headers, name="Terminal room")

    forbidden = client.post(
        f"/api/v1/rooms/{room['id']}/end",
        headers=visitor_headers,
        json={"expectedRevision": "1", "operationId": str(uuid4())},
    )
    assert forbidden.status_code == 403
    ended = client.post(
        f"/api/v1/rooms/{room['id']}/end",
        headers=host_headers,
        json={"expectedRevision": "1", "operationId": str(uuid4())},
    )
    assert ended.status_code == 200, ended.text
    assert ended.json()["status"] == "ended"
    assert ended.json()["endedAt"] is not None
    assert client.get("/api/v1/rooms", headers=visitor_headers).json()["items"] == []
    assert client.get(
        f"/api/v1/rooms/{room['id']}", headers=visitor_headers
    ).status_code == 404
    assert client.get(
        f"/api/v1/rooms/{room['id']}", headers=host_headers
    ).status_code == 200

    update = client.patch(
        f"/api/v1/rooms/{room['id']}",
        headers=host_headers,
        json={
            "expectedRevision": ended.json()["revision"],
            "operationId": str(uuid4()),
            "name": "Reopened room",
        },
    )
    assert update.status_code == 409
    assert update.json()["error"]["code"] == "ROOM_ENDED"


def test_room_discovery_host_controls_access_and_lifecycle(room_api) -> None:
    client, delivery, engine, _app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-discovery-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "room-discovery-invitee@example.com"
    )
    _outsider_id, outsider_headers = _create_user(
        client, delivery, "room-discovery-outsider@example.com"
    )
    public_room = _create_room(
        client,
        host_headers,
        name="Public discovery room",
        description="Live room metadata",
    )
    private_room = _create_room(
        client,
        host_headers,
        name="Private discovery room",
        visibility="private",
    )

    forbidden = client.post(
        f"/api/v1/rooms/{public_room['id']}/discovery",
        headers=outsider_headers,
    )
    assert forbidden.status_code == 403
    assert client.post(
        f"/api/v1/rooms/{public_room['id']}/discovery/rotate",
        headers=outsider_headers,
    ).status_code == 403
    assert client.delete(
        f"/api/v1/rooms/{public_room['id']}/discovery",
        headers=outsider_headers,
    ).status_code == 403
    assert client.post(
        f"/api/v1/rooms/{private_room['id']}/discovery",
        headers=outsider_headers,
    ).status_code == 404

    public_mapping = client.post(
        f"/api/v1/rooms/{public_room['id']}/discovery",
        headers=host_headers,
    )
    assert public_mapping.status_code == 200
    public_identifier = public_mapping.json()["identifier"]
    repeated_assignment = client.post(
        f"/api/v1/rooms/{public_room['id']}/discovery",
        headers=host_headers,
    )
    assert repeated_assignment.json()["identifier"] == public_identifier

    assert (
        client.get(f"/api/v1/rooms/discovery/{public_identifier}").status_code
        == 401
    )
    visitor_lookup = client.get(
        f"/api/v1/rooms/discovery/{public_identifier}",
        headers=outsider_headers,
    )
    assert visitor_lookup.status_code == 200
    assert visitor_lookup.json() == {
        "roomId": public_room["id"],
        "name": "Public discovery room",
        "description": "Live room metadata",
        "genre": None,
        "visibility": "public",
        "status": "active",
    }
    assert (
        client.get(
            f"/api/v1/rooms/{public_room['id']}",
            headers=outsider_headers,
        ).json()["participantsCount"]
        == 1
    )

    rotated = client.post(
        f"/api/v1/rooms/{public_room['id']}/discovery/rotate",
        headers=host_headers,
    )
    assert rotated.status_code == 200
    rotated_identifier = rotated.json()["identifier"]
    assert rotated_identifier != public_identifier
    assert client.get(
        f"/api/v1/rooms/discovery/{public_identifier}",
        headers=outsider_headers,
    ).status_code == 404
    assert client.get(
        f"/api/v1/rooms/discovery/{rotated_identifier}",
        headers=outsider_headers,
    ).status_code == 200

    private_mapping = client.post(
        f"/api/v1/rooms/{private_room['id']}/discovery",
        headers=host_headers,
    )
    private_identifier = private_mapping.json()["identifier"]
    assert private_identifier != public_identifier
    duplicate_identifier_room = _create_room(
        client,
        host_headers,
        name="Duplicate identifier guard",
    )
    with Session(engine) as db:
        db.add(
            RoomDiscoveryMapping(
                room_id=UUID(duplicate_identifier_room["id"]),
                identifier=UUID(rotated_identifier),
            )
        )
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()
    invitation = _invitation(
        client, private_room["id"], host_headers, invitee_id, "1"
    )
    pending_lookup = client.get(
        f"/api/v1/rooms/discovery/{private_identifier}",
        headers=invitee_headers,
    )
    unknown_lookup = client.get(
        f"/api/v1/rooms/discovery/{uuid4()}",
        headers=invitee_headers,
    )
    outsider_lookup = client.get(
        f"/api/v1/rooms/discovery/{private_identifier}",
        headers=outsider_headers,
    )
    assert pending_lookup.status_code == unknown_lookup.status_code == 404
    assert (
        pending_lookup.json()["error"]["code"]
        == unknown_lookup.json()["error"]["code"]
    )
    assert outsider_lookup.status_code == 404
    assert (
        outsider_lookup.json()["error"]["code"]
        == unknown_lookup.json()["error"]["code"]
    )

    accepted = _respond(
        client, invitation["id"], invitee_headers, "accepted"
    )
    assert accepted.status_code == 200
    authorized_lookup = client.get(
        f"/api/v1/rooms/discovery/{private_identifier}",
        headers=invitee_headers,
    )
    assert authorized_lookup.status_code == 200
    assert authorized_lookup.json()["roomId"] == private_room["id"]
    assert set(authorized_lookup.json()) == {
        "roomId",
        "name",
        "description",
        "genre",
        "visibility",
        "status",
    }

    revoked = client.delete(
        f"/api/v1/rooms/{public_room['id']}/discovery",
        headers=host_headers,
    )
    assert revoked.status_code == 204
    assert client.get(
        f"/api/v1/rooms/discovery/{rotated_identifier}",
        headers=outsider_headers,
    ).status_code == 404
    reassigned = client.post(
        f"/api/v1/rooms/{public_room['id']}/discovery",
        headers=host_headers,
    )
    assert reassigned.status_code == 200
    assert reassigned.json()["identifier"] not in {
        public_identifier,
        rotated_identifier,
    }

    private_current = client.get(
        f"/api/v1/rooms/{private_room['id']}",
        headers=host_headers,
    )
    ended = client.post(
        f"/api/v1/rooms/{private_room['id']}/end",
        headers=host_headers,
        json={
            "expectedRevision": private_current.json()["revision"],
            "operationId": str(uuid4()),
        },
    )
    assert ended.status_code == 200
    with Session(engine) as db:
        ended_mapping = db.scalar(
            select(RoomDiscoveryMapping).where(
                RoomDiscoveryMapping.room_id == UUID(private_room["id"])
            )
        )
        assert ended_mapping is not None
        assert ended_mapping.revoked_at is not None
    assert client.get(
        f"/api/v1/rooms/discovery/{private_identifier}",
        headers=host_headers,
    ).status_code == 404


def test_room_discovery_lookup_is_rate_limited_per_account_and_ip(
    room_api, monkeypatch
) -> None:
    from app.rooms import routes as room_routes

    client, delivery, engine, _app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-discovery-limit-host@example.com"
    )
    _first_id, first_headers = _create_user(
        client, delivery, "room-discovery-limit-first@example.com"
    )
    _second_id, second_headers = _create_user(
        client, delivery, "room-discovery-limit-second@example.com"
    )
    room = _create_room(client, host_headers, name="Rate limited room")
    mapping = client.post(
        f"/api/v1/rooms/{room['id']}/discovery",
        headers=host_headers,
    ).json()
    lookup_url = f"/api/v1/rooms/discovery/{mapping['identifier']}"
    monkeypatch.setattr(room_routes, "_DISCOVERY_LOOKUP_ACCOUNT_LIMIT", 1)
    monkeypatch.setattr(room_routes, "_DISCOVERY_LOOKUP_IP_LIMIT", 100)

    assert client.get(lookup_url, headers=first_headers).status_code == 200
    limited_account = client.get(lookup_url, headers=first_headers)
    assert limited_account.status_code == 429
    assert limited_account.json()["error"]["code"] == "RATE_LIMITED"
    assert int(limited_account.headers["Retry-After"]) > 0

    with Session(engine) as db:
        db.execute(delete(AuthRateLimitBucket))
        db.commit()
    monkeypatch.setattr(room_routes, "_DISCOVERY_LOOKUP_ACCOUNT_LIMIT", 100)
    monkeypatch.setattr(room_routes, "_DISCOVERY_LOOKUP_IP_LIMIT", 1)
    assert client.get(lookup_url, headers=first_headers).status_code == 200
    limited_ip = client.get(lookup_url, headers=second_headers)
    assert limited_ip.status_code == 429
    assert limited_ip.json()["error"]["code"] == "RATE_LIMITED"


def test_active_private_websocket_is_closed_after_invitation_revocation(room_api) -> None:
    client, delivery, _engine, _app = room_api
    host_id, host_headers = _create_user(
        client, delivery, "room-ws-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "room-ws-invitee@example.com"
    )
    room = _create_room(
        client, host_headers, name="Realtime private", visibility="private"
    )
    invitation = _invitation(client, room["id"], host_headers, invitee_id, "1")
    assert _respond(client, invitation["id"], invitee_headers).status_code == 200

    with client.websocket_connect(
        f"/api/v1/rooms/{room['id']}/events",
        headers=invitee_headers,
    ) as websocket:
        initial = websocket.receive_json()
        assert initial["type"] == "room.resync_required"
        revoked = client.delete(
            f"/api/v1/rooms/{room['id']}/invitations/{invitation['id']}",
            headers=host_headers,
        )
        assert revoked.status_code == 200
        with pytest.raises(WebSocketDisconnect):
            websocket.receive_json()

    assert host_id != invitee_id


def test_browser_room_websocket_auth_receives_changes_and_recovers_snapshot(
    room_api,
) -> None:
    client, delivery, _engine, app = room_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-browser-ws-host@example.com"
    )
    _viewer_id, viewer_headers = _create_user(
        client, delivery, "room-browser-ws-viewer@example.com"
    )
    room = _create_room(client, host_headers, name="Browser realtime room")
    app.state.settings = app.state.settings.model_copy(
        update={"websocket_allowed_origins": "https://web.example"}
    )
    origin_headers = {"Origin": "https://web.example"}
    access_token = viewer_headers["Authorization"].removeprefix("Bearer ")

    with client.websocket_connect(
        f"/api/v1/rooms/{room['id']}/events?afterRevision=1",
        headers=origin_headers,
    ) as websocket:
        websocket.send_json({"type": "auth", "accessToken": access_token})
        updated = client.patch(
            f"/api/v1/rooms/{room['id']}",
            headers=host_headers,
            json={
                "expectedRevision": "1",
                "operationId": str(uuid4()),
                "name": "Browser realtime room updated",
            },
        )
        assert updated.status_code == 200
        event = websocket.receive_json()
        assert event["type"] == "room.updated"
        assert event["revision"] == "2"

    with client.websocket_connect(
        f"/api/v1/rooms/{room['id']}/events?afterRevision=1",
        headers=origin_headers,
    ) as websocket:
        websocket.send_json({"type": "auth", "accessToken": access_token})
        resync = websocket.receive_json()
        assert resync["type"] == "room.resync_required"
        assert resync["revision"] == "2"
