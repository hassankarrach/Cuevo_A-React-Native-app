from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.email import InMemoryEmailDelivery
from app.catalog.importer import seed_demo_catalog
from app.catalog.models import Song
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_db_engine
from app.main import create_app
from app.rooms.models import QueueEntry, QueueVote, Room


@pytest.fixture
def queue_api():
    engine = get_db_engine()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        seed_demo_catalog(db)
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
    password = "queue-test-password"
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
    name: str = "Queue voting room",
    visibility: str = "public",
) -> dict:
    response = client.post(
        "/api/v1/rooms",
        headers=headers,
        json={
            "name": name,
            "visibility": visibility,
            "operationId": str(uuid4()),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _song_ids(engine) -> list[UUID]:
    with Session(engine) as db:
        return list(db.scalars(select(Song.id).order_by(Song.id)).all())


def _suggest(
    client: TestClient,
    room_id: str,
    headers: dict[str, str],
    song_id: UUID,
    revision: str,
    *,
    operation_id: UUID | None = None,
):
    return client.post(
        f"/api/v1/rooms/{room_id}/queue/suggestions",
        headers=headers,
        json={
            "songId": str(song_id),
            "expectedRevision": revision,
            "operationId": str(operation_id or uuid4()),
        },
    )


def _vote(
    client: TestClient,
    room_id: str,
    entry_id: str,
    headers: dict[str, str],
    value: int,
    revision: str,
    *,
    operation_id: UUID | None = None,
):
    return client.put(
        f"/api/v1/rooms/{room_id}/queue/{entry_id}/vote",
        headers=headers,
        json={
            "value": value,
            "expectedRevision": revision,
            "operationId": str(operation_id or uuid4()),
        },
    )


def test_suggestions_rank_by_net_score_then_stable_insertion_order(queue_api) -> None:
    client, delivery, engine, _app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "queue-rank-host@example.com"
    )
    _voter_id, voter_headers = _create_user(
        client, delivery, "queue-rank-voter@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]
    songs = _song_ids(engine)
    first = _suggest(client, room_id, host_headers, songs[0], "1")
    second = _suggest(client, room_id, voter_headers, songs[1], "2")
    third = _suggest(client, room_id, host_headers, songs[2], "3")
    assert [first.status_code, second.status_code, third.status_code] == [200] * 3
    entry_ids = [item["id"] for item in third.json()["items"]]
    assert [item["insertionOrder"] for item in third.json()["items"]] == [0, 1, 2]

    voted = _vote(
        client, room_id, entry_ids[1], voter_headers, 1, "4"
    )
    assert voted.status_code == 200, voted.text
    snapshot = voted.json()
    assert [item["id"] for item in snapshot["items"]] == [
        entry_ids[1],
        entry_ids[0],
        entry_ids[2],
    ]
    assert [item["score"] for item in snapshot["items"]] == [1, 0, 0]
    assert snapshot["items"][0]["myVote"] == 1
    assert snapshot["items"][1]["myVote"] == 0
    assert snapshot["revision"] == "5"

    # A different viewer gets their own vote state, not the previous viewer's.
    host_snapshot = client.get(
        f"/api/v1/rooms/{room_id}/queue", headers=host_headers
    )
    assert host_snapshot.status_code == 200
    assert host_snapshot.json()["items"][0]["score"] == 1
    assert host_snapshot.json()["items"][0]["myVote"] == 0


def test_vote_retry_change_and_withdraw_are_set_operations(queue_api) -> None:
    client, delivery, engine, _app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "queue-retry-host@example.com"
    )
    _voter_id, voter_headers = _create_user(
        client, delivery, "queue-retry-voter@example.com"
    )
    room = _create_room(client, host_headers)
    entry = _suggest(
        client, room["id"], host_headers, _song_ids(engine)[0], "1"
    ).json()["items"][0]

    operation_id = uuid4()
    plus_one = _vote(
        client,
        room["id"],
        entry["id"],
        voter_headers,
        1,
        "2",
        operation_id=operation_id,
    )
    retried = _vote(
        client,
        room["id"],
        entry["id"],
        voter_headers,
        1,
        "2",
        operation_id=operation_id,
    )
    assert plus_one.status_code == retried.status_code == 200
    assert plus_one.json()["revision"] == retried.json()["revision"] == "3"
    assert plus_one.json()["items"][0]["score"] == 1
    reused = _vote(
        client,
        room["id"],
        entry["id"],
        voter_headers,
        -1,
        "2",
        operation_id=operation_id,
    )
    assert reused.status_code == 409
    assert reused.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    changed = _vote(client, room["id"], entry["id"], voter_headers, -1, "3")
    assert changed.status_code == 200, changed.text
    assert changed.json()["items"][0]["score"] == -1
    assert changed.json()["items"][0]["myVote"] == -1

    withdrawn = _vote(client, room["id"], entry["id"], voter_headers, 0, "4")
    assert withdrawn.status_code == 200, withdrawn.text
    assert withdrawn.json()["items"][0]["score"] == 0
    assert withdrawn.json()["items"][0]["myVote"] == 0
    with Session(engine) as db:
        rows = db.scalars(
            select(QueueVote).where(
                QueueVote.queue_entry_id == UUID(entry["id"]),
                QueueVote.account_id == _voter_id,
            )
        ).all()
        assert len(rows) == 1
        assert rows[0].value == 0


def test_concurrent_retries_and_votes_preserve_queue_invariants(queue_api) -> None:
    client, delivery, engine, app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "queue-race-host@example.com"
    )
    _first_id, first_headers = _create_user(
        client, delivery, "queue-race-first@example.com"
    )
    _second_id, second_headers = _create_user(
        client, delivery, "queue-race-second@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]
    songs = _song_ids(engine)
    first_entry = _suggest(
        client, room_id, host_headers, songs[0], "1"
    ).json()["items"][0]
    second_entry = _suggest(
        client, room_id, host_headers, songs[1], "2"
    ).json()["items"][1]

    repeated_operation = uuid4()

    def same_request() -> tuple[int, dict]:
        with TestClient(app, raise_server_exceptions=False) as concurrent_client:
            response = _vote(
                concurrent_client,
                room_id,
                first_entry["id"],
                first_headers,
                1,
                "3",
                operation_id=repeated_operation,
            )
        return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        repeated_results = list(pool.map(lambda _index: same_request(), range(2)))
    assert [status for status, _body in repeated_results] == [200, 200]
    assert {body["revision"] for _status, body in repeated_results} == {"4"}
    with Session(engine) as db:
        assert db.scalar(
            select(QueueVote).where(
                QueueVote.queue_entry_id == UUID(first_entry["id"]),
                QueueVote.account_id == _first_id,
            )
        ).value == 1

    def distinct_vote(
        values: tuple[dict[str, str], str, str, int, UUID]
    ) -> tuple[int, dict]:
        headers, entry_id, expected_revision, value, operation_id = values
        with TestClient(app, raise_server_exceptions=False) as concurrent_client:
            response = _vote(
                concurrent_client,
                room_id,
                entry_id,
                headers,
                value,
                expected_revision,
                operation_id=operation_id,
            )
        return response.status_code, response.json()

    same_track_requests = [
        (host_headers, first_entry["id"], "4", 1, uuid4()),
        (second_headers, first_entry["id"], "4", -1, uuid4()),
    ]
    with ThreadPoolExecutor(max_workers=2) as pool:
        same_track_results = list(pool.map(distinct_vote, same_track_requests))
    assert sorted(status for status, _body in same_track_results) == [200, 409]
    same_track_conflict_index = next(
        index
        for index, (status, _body) in enumerate(same_track_results)
        if status == 409
    )
    same_track_winner = next(
        body for status, body in same_track_results if status == 200
    )
    _headers, entry_id, _revision, value, operation_id = same_track_requests[
        same_track_conflict_index
    ]
    same_track_retry = _vote(
        client,
        room_id,
        entry_id,
        same_track_requests[same_track_conflict_index][0],
        value,
        same_track_winner["revision"],
        operation_id=operation_id,
    )
    assert same_track_retry.status_code == 200, same_track_retry.text

    requests = [
        (
            second_headers,
            first_entry["id"],
            same_track_retry.json()["revision"],
            -1,
            uuid4(),
        ),
        (
            second_headers,
            second_entry["id"],
            same_track_retry.json()["revision"],
            1,
            uuid4(),
        ),
    ]
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(distinct_vote, requests))
    assert sorted(status for status, _body in results) == [200, 409]
    conflict_index = next(
        index for index, (status, _body) in enumerate(results) if status == 409
    )
    conflict = results[conflict_index][1]
    assert conflict["error"]["code"] == "REVISION_CONFLICT"
    assert conflict["error"]["details"]["currentRevision"] == "7"
    winner = next(body for status, body in results if status == 200)
    current_revision = winner["revision"]
    _headers, conflict_entry_id, _revision, conflict_value, _operation_id = requests[
        conflict_index
    ]
    retry = _vote(
        client,
        room_id,
        conflict_entry_id,
        requests[conflict_index][0],
        conflict_value,
        current_revision,
    )
    assert retry.status_code == 200, retry.text

    final = client.get(f"/api/v1/rooms/{room_id}/queue", headers=host_headers)
    assert final.status_code == 200
    by_id = {item["id"]: item for item in final.json()["items"]}
    assert by_id[first_entry["id"]]["score"] == 1
    assert by_id[second_entry["id"]]["score"] == 1
    assert len(by_id) == 2


def test_suggestion_duplicates_removal_permissions_and_resuggest_after_play(queue_api):
    client, delivery, engine, _app = queue_api
    host_id, host_headers = _create_user(
        client, delivery, "queue-remove-host@example.com"
    )
    author_id, author_headers = _create_user(
        client, delivery, "queue-remove-author@example.com"
    )
    _other_id, other_headers = _create_user(
        client, delivery, "queue-remove-other@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]
    song_id = _song_ids(engine)[0]
    suggestion_operation = uuid4()
    suggested = _suggest(
        client,
        room_id,
        author_headers,
        song_id,
        "1",
        operation_id=suggestion_operation,
    )
    assert suggested.status_code == 200
    entry = suggested.json()["items"][0]
    suggestion_retry = _suggest(
        client,
        room_id,
        author_headers,
        song_id,
        "1",
        operation_id=suggestion_operation,
    )
    assert suggestion_retry.status_code == 200
    assert suggestion_retry.json()["revision"] == "2"
    assert [item["id"] for item in suggestion_retry.json()["items"]] == [
        entry["id"]
    ]
    duplicate = _suggest(client, room_id, host_headers, song_id, "2")
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "DUPLICATE_SONG"
    voted = _vote(client, room_id, entry["id"], other_headers, 1, "2")
    assert voted.status_code == 200

    denied = client.request(
        "DELETE",
        f"/api/v1/rooms/{room_id}/queue/{entry['id']}",
        headers=other_headers,
        json={"expectedRevision": "3", "operationId": str(uuid4())},
    )
    assert denied.status_code == 403
    removed = client.request(
        "DELETE",
        f"/api/v1/rooms/{room_id}/queue/{entry['id']}",
        headers=author_headers,
        json={"expectedRevision": "3", "operationId": str(uuid4())},
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["items"] == []

    resuggested = _suggest(client, room_id, host_headers, song_id, "4")
    assert resuggested.status_code == 200, resuggested.text
    replacement = resuggested.json()["items"][0]
    assert replacement["id"] != entry["id"]
    assert replacement["insertionOrder"] == 1

    with Session(engine) as db:
        old_entry = db.get(QueueEntry, UUID(entry["id"]))
        assert old_entry is not None
        old_entry.status = "played"
        replacement_row = db.get(QueueEntry, UUID(replacement["id"]))
        assert replacement_row is not None
        replacement_row.status = "played"
        retained_vote = db.scalar(
            select(QueueVote).where(
                QueueVote.queue_entry_id == UUID(entry["id"]),
            )
        )
        assert retained_vote is not None
        assert retained_vote.value == 1
        db.commit()
    # A completed track can be suggested again; each occurrence keeps its ID.
    with Session(engine) as db:
        room_row = db.get(Room, UUID(room_id))
        room_row.revision += 1
        db.commit()
    again = _suggest(client, room_id, author_headers, song_id, "6")
    assert again.status_code == 200, again.text
    assert [item["insertionOrder"] for item in again.json()["items"]] == [2]
    another = _suggest(
        client, room_id, author_headers, _song_ids(engine)[1], "7"
    )
    assert another.status_code == 200
    host_removal = client.request(
        "DELETE",
        f"/api/v1/rooms/{room_id}/queue/{another.json()['items'][-1]['id']}",
        headers=host_headers,
        json={"expectedRevision": "8", "operationId": str(uuid4())},
    )
    assert host_removal.status_code == 200, host_removal.text
    assert host_id != author_id


def test_public_private_invitation_current_track_and_ended_restrictions(queue_api):
    client, delivery, engine, _app = queue_api
    host_id, host_headers = _create_user(
        client, delivery, "queue-access-host@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "queue-access-invitee@example.com"
    )
    _stranger_id, stranger_headers = _create_user(
        client, delivery, "queue-access-stranger@example.com"
    )
    public = _create_room(client, host_headers)
    public_entry = _suggest(
        client, public["id"], stranger_headers, _song_ids(engine)[0], "1"
    )
    assert public_entry.status_code == 200

    private = _create_room(
        client, host_headers, name="Private queue", visibility="private"
    )
    private_id = private["id"]
    inaccessible = client.get(
        f"/api/v1/rooms/{private_id}/queue", headers=stranger_headers
    )
    assert inaccessible.status_code == 404
    invitation = client.post(
        f"/api/v1/rooms/{private_id}/invitations",
        headers=host_headers,
        json={
            "expectedRevision": "1",
            "operationId": str(uuid4()),
            "inviteeAccountId": str(invitee_id),
        },
    )
    assert invitation.status_code == 201
    accepted = client.post(
        f"/api/v1/rooms/invitations/{invitation.json()['id']}/respond",
        headers=invitee_headers,
        json={"response": "accepted"},
    )
    assert accepted.status_code == 200
    accessible = client.get(
        f"/api/v1/rooms/{private_id}/queue", headers=invitee_headers
    )
    assert accessible.status_code == 200
    private_entry = _suggest(
        client, private_id, invitee_headers, _song_ids(engine)[1], "3"
    )
    assert private_entry.status_code == 200

    current = private_entry.json()["items"][0]
    with Session(engine) as db:
        row = db.get(QueueEntry, UUID(current["id"]))
        row.status = "current"
        db.commit()
    current_snapshot = client.get(
        f"/api/v1/rooms/{private_id}/queue", headers=invitee_headers
    )
    assert current_snapshot.status_code == 200
    assert current_snapshot.json()["currentEntry"]["id"] == current["id"]
    assert current_snapshot.json()["items"] == []
    current_vote = _vote(
        client,
        private_id,
        current["id"],
        invitee_headers,
        1,
        current_snapshot.json()["revision"],
    )
    assert current_vote.status_code == 409
    assert current_vote.json()["error"]["code"] == "CURRENT_TRACK"
    current_removal = client.request(
        "DELETE",
        f"/api/v1/rooms/{private_id}/queue/{current['id']}",
        headers=invitee_headers,
        json={
            "expectedRevision": current_snapshot.json()["revision"],
            "operationId": str(uuid4()),
        },
    )
    assert current_removal.status_code == 409
    assert current_removal.json()["error"]["code"] == "CURRENT_TRACK"

    next_entry = _suggest(
        client, private_id, invitee_headers, _song_ids(engine)[2], "4"
    )
    assert next_entry.status_code == 200
    revoked = client.request(
        "DELETE",
        f"/api/v1/rooms/{private_id}/invitations/{invitation.json()['id']}",
        headers=host_headers,
    )
    assert revoked.status_code == 200
    assert client.get(
        f"/api/v1/rooms/{private_id}/queue", headers=invitee_headers
    ).status_code == 404
    after_revoke = _vote(
        client,
        private_id,
        next_entry.json()["items"][0]["id"],
        invitee_headers,
        1,
        "6",
    )
    assert after_revoke.status_code == 404

    ended = client.post(
        f"/api/v1/rooms/{private_id}/end",
        headers=host_headers,
        json={"expectedRevision": "6", "operationId": str(uuid4())},
    )
    assert ended.status_code == 200, ended.text
    after_end = client.get(
        f"/api/v1/rooms/{private_id}/queue", headers=host_headers
    )
    assert after_end.status_code == 200
    rejected = _vote(
        client,
        private_id,
        current["id"],
        host_headers,
        1,
        after_end.json()["revision"],
    )
    assert rejected.status_code == 409
    assert rejected.json()["error"]["code"] == "ROOM_ENDED"
    assert host_id != invitee_id


def test_invite_only_policy_remains_disabled_without_room_license(queue_api):
    client, delivery, engine, _app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "queue-license-host@example.com"
    )
    room = _create_room(client, host_headers)
    with Session(engine) as db:
        room_row = db.get(Room, UUID(room["id"]))
        room_row.vote_eligibility = "invitees"
        db.commit()
    snapshot = client.get(
        f"/api/v1/rooms/{room['id']}", headers=host_headers
    )
    assert snapshot.status_code == 200
    assert snapshot.json()["permissions"]["canVote"] is False
    rejected = _suggest(
        client, room["id"], host_headers, _song_ids(engine)[0], "1"
    )
    assert rejected.status_code == 403
    assert rejected.json()["error"]["code"] == "LICENSE_REQUIRED"


def test_queue_websocket_publishes_committed_invalidation_and_resync(queue_api):
    client, delivery, engine, app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "queue-ws-host@example.com"
    )
    _voter_id, voter_headers = _create_user(
        client, delivery, "queue-ws-voter@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]
    with client.websocket_connect(
        f"/api/v1/rooms/{room_id}/events?afterRevision=1",
        headers=voter_headers,
    ) as websocket:
        suggested = _suggest(
            client, room_id, host_headers, _song_ids(engine)[0], "1"
        )
        assert suggested.status_code == 200
        event = websocket.receive_json()
        assert event["type"] == "room.queue.updated"
        assert event["revision"] == "2"
        assert event["payload"] == {"change": "queue"}
        assert "myVote" not in event["payload"]
        assert "score" not in event["payload"]
        entry_id = suggested.json()["items"][0]["id"]
        voted = _vote(
            client, room_id, entry_id, voter_headers, 1, "2"
        )
        assert voted.status_code == 200
        vote_event = websocket.receive_json()
        assert vote_event["type"] == "room.queue.updated"
        assert vote_event["revision"] == "3"
        assert vote_event["payload"] == {"change": "queue"}
        host_snapshot = client.get(
            f"/api/v1/rooms/{room_id}/queue", headers=host_headers
        )
        assert host_snapshot.json()["items"][0]["score"] == 1
        assert host_snapshot.json()["items"][0]["myVote"] == 0
        assert voted.json()["items"][0]["myVote"] == 1

    with client.websocket_connect(
        f"/api/v1/rooms/{room_id}/events?afterRevision=1",
        headers=voter_headers,
    ) as websocket:
        resync = websocket.receive_json()
        assert resync["type"] == "room.resync_required"
        assert resync["revision"] == "3"
