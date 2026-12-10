from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect

from app.auth.email import InMemoryEmailDelivery
from app.auth.models import AuthSession
from app.auth.security import keyed_digest, utc_now
from app.catalog.importer import (
    AUDIUS_DEMO_DATA_PATH,
    load_catalog,
    seed_demo_catalog,
)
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


def _join_room(
    client: TestClient,
    room_id: str,
    headers: dict[str, str],
) -> dict:
    snapshot = client.get(f"/api/v1/rooms/{room_id}", headers=headers)
    assert snapshot.status_code == 200, snapshot.text
    if snapshot.json()["viewerRole"] in {"host", "member"}:
        return snapshot.json()
    joined = client.post(
        f"/api/v1/rooms/{room_id}/join",
        headers=headers,
        json={
            "expectedRevision": snapshot.json()["revision"],
            "operationId": str(uuid4()),
        },
    )
    assert joined.status_code == 200, joined.text
    return joined.json()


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


def _playback_command(
    client: TestClient,
    room_id: str,
    headers: dict[str, str],
    command: str,
    revision: str,
    *,
    operation_id: UUID | None = None,
    **fields,
):
    return client.post(
        f"/api/v1/rooms/{room_id}/playback/{command}",
        headers=headers,
        json={
            "expectedRevision": revision,
            "operationId": str(operation_id or uuid4()),
            **fields,
        },
    )


def test_public_room_queue_mutations_require_active_membership(queue_api) -> None:
    client, delivery, engine, _app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-membership-host@example.com"
    )
    _member_id, member_headers = _create_user(
        client, delivery, "room-membership-member@example.com"
    )
    _visitor_id, visitor_headers = _create_user(
        client, delivery, "room-membership-visitor@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]
    song_ids = _song_ids(engine)
    host_entry = _suggest(client, room_id, host_headers, song_ids[0], "1")
    assert host_entry.status_code == 200, host_entry.text
    entry_id = host_entry.json()["items"][0]["id"]
    revision = host_entry.json()["revision"]

    for headers in (member_headers, visitor_headers):
        detail = client.get(f"/api/v1/rooms/{room_id}", headers=headers)
        assert detail.status_code == 200
        assert detail.json()["viewerRole"] == "visitor"
        assert detail.json()["permissions"]["canRead"] is True
        assert detail.json()["permissions"]["canVote"] is False
        assert detail.json()["permissions"]["canJoin"] is True
        preview = client.get(f"/api/v1/rooms/{room_id}/queue", headers=headers)
        assert preview.status_code == 200
        assert preview.json()["items"][0]["id"] == entry_id
        suggestion = _suggest(
            client, room_id, headers, song_ids[1], revision
        )
        assert suggestion.status_code == 403
        assert suggestion.json()["error"]["code"] == "ROOM_JOIN_REQUIRED"
        vote = _vote(client, room_id, entry_id, headers, 1, revision)
        assert vote.status_code == 403
        assert vote.json()["error"]["code"] == "ROOM_JOIN_REQUIRED"

    joined = _join_room(client, room_id, member_headers)
    assert joined["viewerRole"] == "member"
    assert joined["participantsCount"] == 2
    assert joined["permissions"]["canVote"] is True
    joined_snapshot = client.get(f"/api/v1/rooms/{room_id}", headers=member_headers)
    assert joined_snapshot.status_code == 200
    joined_accounts = {
        item["accountId"] for item in joined_snapshot.json()["participants"]
    }
    assert joined_accounts == {
        str(_host_id),
        str(_member_id),
    }
    suggestion = _suggest(
        client, room_id, member_headers, song_ids[1], joined["revision"]
    )
    assert suggestion.status_code == 200, suggestion.text
    entry_ids = {item["id"] for item in suggestion.json()["items"]}
    member_entry_id = next(entry for entry in entry_ids if entry != entry_id)
    voted = _vote(
        client,
        room_id,
        member_entry_id,
        member_headers,
        1,
        suggestion.json()["revision"],
    )
    assert voted.status_code == 200, voted.text

    left = client.post(
        f"/api/v1/rooms/{room_id}/leave",
        headers=member_headers,
        json={
            "expectedRevision": voted.json()["revision"],
            "operationId": str(uuid4()),
        },
    )
    assert left.status_code == 200, left.text
    assert left.json()["viewerRole"] == "visitor"
    assert left.json()["permissions"]["canVote"] is False
    after_leave = client.get(
        f"/api/v1/rooms/{room_id}", headers=member_headers
    )
    assert after_leave.status_code == 200
    assert after_leave.json()["viewerRole"] == "visitor"
    assert after_leave.json()["permissions"]["canVote"] is False
    assert after_leave.json()["participantsCount"] == 1
    assert [item["accountId"] for item in after_leave.json()["participants"]] == [
        str(_host_id)
    ]
    for mutation in (
        _suggest(client, room_id, member_headers, song_ids[2], left.json()["revision"]),
        _vote(client, room_id, entry_id, member_headers, -1, left.json()["revision"]),
        _suggest(client, room_id, visitor_headers, song_ids[2], left.json()["revision"]),
        _vote(client, room_id, entry_id, visitor_headers, -1, left.json()["revision"]),
    ):
        assert mutation.status_code == 403
        assert mutation.json()["error"]["code"] == "ROOM_JOIN_REQUIRED"

    host_detail = client.get(f"/api/v1/rooms/{room_id}", headers=host_headers)
    assert host_detail.json()["viewerRole"] == "host"
    assert host_detail.json()["permissions"]["canVote"] is True


def test_concurrent_join_and_vote_cannot_bypass_membership(queue_api) -> None:
    client, delivery, engine, app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "room-membership-race-host@example.com"
    )
    _visitor_id, visitor_headers = _create_user(
        client, delivery, "room-membership-race-visitor@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]
    entry = _suggest(
        client, room_id, host_headers, _song_ids(engine)[0], "1"
    ).json()["items"][0]
    initial_revision = "2"
    operation_id = uuid4()

    def join():
        with TestClient(app, raise_server_exceptions=False) as concurrent_client:
            response = concurrent_client.post(
                f"/api/v1/rooms/{room_id}/join",
                headers=visitor_headers,
                json={
                    "expectedRevision": initial_revision,
                    "operationId": str(uuid4()),
                },
            )
        return response.status_code, response.json()

    def vote():
        with TestClient(app, raise_server_exceptions=False) as concurrent_client:
            response = _vote(
                concurrent_client,
                room_id,
                entry["id"],
                visitor_headers,
                1,
                initial_revision,
                operation_id=operation_id,
            )
        return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        join_future = pool.submit(join)
        vote_future = pool.submit(vote)
        join_status, join_body = join_future.result()
        vote_status, vote_body = vote_future.result()
    assert join_status == 200, join_body
    assert vote_status in {403, 409}, vote_body
    assert vote_body["error"]["code"] in {"ROOM_JOIN_REQUIRED", "REVISION_CONFLICT"}

    snapshot = client.get(f"/api/v1/rooms/{room_id}", headers=visitor_headers)
    assert snapshot.status_code == 200
    assert snapshot.json()["permissions"]["canVote"] is True
    queue = client.get(
        f"/api/v1/rooms/{room_id}/queue", headers=visitor_headers
    )
    assert queue.status_code == 200
    assert queue.json()["items"][0]["myVote"] == 0
    permitted_vote = _vote(
        client,
        room_id,
        entry["id"],
        visitor_headers,
        1,
        snapshot.json()["revision"],
        operation_id=operation_id,
    )
    assert permitted_vote.status_code == 200, permitted_vote.text
    assert permitted_vote.json()["items"][0]["myVote"] == 1


def test_audius_catalog_mapping_flows_through_queue_and_idempotent_playback(
    queue_api,
) -> None:
    client, delivery, _engine, _app = queue_api
    records = load_catalog(AUDIUS_DEMO_DATA_PATH)
    mercy = next(
        record for record in records if record.provider_track_id == "yNxE28E"
    )
    golden = next(
        record for record in records if record.provider_track_id == "z2Jgq"
    )
    _host_id, host_headers = _create_user(
        client, delivery, "audius-playback-host@example.com"
    )
    room_id = _create_room(client, host_headers)["id"]

    for record in (mercy, golden):
        response = client.get(f"/api/v1/songs/{record.id}")
        assert response.status_code == 200
        assert response.json()["sources"][0]["providerName"] == "Audius"
        assert (
            response.json()["sources"][0]["providerTrackId"]
            == record.provider_track_id
        )

    first_suggestion = _suggest(
        client, room_id, host_headers, mercy.id, "1"
    )
    assert first_suggestion.status_code == 200, first_suggestion.text
    second_suggestion = _suggest(
        client,
        room_id,
        host_headers,
        golden.id,
        first_suggestion.json()["revision"],
    )
    assert second_suggestion.status_code == 200, second_suggestion.text
    queue = client.get(f"/api/v1/rooms/{room_id}/queue", headers=host_headers)
    assert queue.status_code == 200
    assert {
        entry["songId"] for entry in queue.json()["items"]
    } == {str(mercy.id), str(golden.id)}

    start = _playback_command(
        client, room_id, host_headers, "play", queue.json()["revision"]
    )
    assert start.status_code == 200, start.text
    assert start.json()["status"] == "starting"
    first_entry_id = start.json()["currentEntryId"]
    transition_id = start.json()["transitionId"]
    ack = _playback_command(
        client,
        room_id,
        host_headers,
        "acknowledge",
        start.json()["revision"],
        transitionId=transition_id,
        result="started",
    )
    assert ack.status_code == 200, ack.text
    assert ack.json()["status"] == "playing"

    completion_operation_id = uuid4()
    completion_fields = {
        "entryId": first_entry_id,
        "transitionId": transition_id,
    }
    complete = _playback_command(
        client,
        room_id,
        host_headers,
        "complete",
        ack.json()["revision"],
        operation_id=completion_operation_id,
        **completion_fields,
    )
    assert complete.status_code == 200, complete.text
    assert complete.json()["status"] == "starting"
    assert complete.json()["currentEntryId"] != first_entry_id

    retried = _playback_command(
        client,
        room_id,
        host_headers,
        "complete",
        ack.json()["revision"],
        operation_id=completion_operation_id,
        **completion_fields,
    )
    assert retried.status_code == 200, retried.text
    assert retried.json()["revision"] == complete.json()["revision"]
    assert retried.json()["currentEntryId"] == complete.json()["currentEntryId"]

    activity = client.get(
        f"/api/v1/rooms/{room_id}/activity?limit=50",
        headers=host_headers,
    )
    assert activity.status_code == 200
    activity_items = activity.json()["items"]
    assert [
        item["payload"]["activity"]
        for item in activity_items
        if item["type"] == "room.queue.updated"
    ] == ["song_suggested", "song_suggested"]
    assert any(
        item["type"] == "room.playback.updated"
        and item["payload"]["status"] == "playing"
        for item in activity_items
    )

    stale = _playback_command(
        client,
        room_id,
        host_headers,
        "complete",
        complete.json()["revision"],
        **completion_fields,
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "STALE_TRANSITION"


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
    _join_room(client, room_id, voter_headers)
    first = _suggest(client, room_id, host_headers, songs[0], "2")
    second = _suggest(client, room_id, voter_headers, songs[1], "3")
    third = _suggest(client, room_id, host_headers, songs[2], "4")
    assert [first.status_code, second.status_code, third.status_code] == [200] * 3
    entry_ids = [item["id"] for item in third.json()["items"]]
    assert [item["insertionOrder"] for item in third.json()["items"]] == [0, 1, 2]

    voted = _vote(
        client, room_id, entry_ids[1], voter_headers, 1, "5"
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
    assert snapshot["revision"] == "6"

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
    _join_room(client, room["id"], voter_headers)
    entry = _suggest(
        client, room["id"], host_headers, _song_ids(engine)[0], "2"
    ).json()["items"][0]

    operation_id = uuid4()
    plus_one = _vote(
        client,
        room["id"],
        entry["id"],
        voter_headers,
        1,
        "3",
        operation_id=operation_id,
    )
    retried = _vote(
        client,
        room["id"],
        entry["id"],
        voter_headers,
        1,
        "3",
        operation_id=operation_id,
    )
    assert plus_one.status_code == retried.status_code == 200
    assert plus_one.json()["revision"] == retried.json()["revision"] == "4"
    assert plus_one.json()["items"][0]["score"] == 1
    reused = _vote(
        client,
        room["id"],
        entry["id"],
        voter_headers,
        -1,
        "3",
        operation_id=operation_id,
    )
    assert reused.status_code == 409
    assert reused.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    changed = _vote(client, room["id"], entry["id"], voter_headers, -1, "4")
    assert changed.status_code == 200, changed.text
    assert changed.json()["items"][0]["score"] == -1
    assert changed.json()["items"][0]["myVote"] == -1

    withdrawn = _vote(client, room["id"], entry["id"], voter_headers, 0, "5")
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
    _join_room(client, room_id, first_headers)
    _join_room(client, room_id, second_headers)
    first_entry = _suggest(
        client, room_id, host_headers, songs[0], "3"
    ).json()["items"][0]
    second_entry = _suggest(
        client, room_id, host_headers, songs[1], "4"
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
                "5",
                operation_id=repeated_operation,
            )
        return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        repeated_results = list(pool.map(lambda _index: same_request(), range(2)))
    assert [status for status, _body in repeated_results] == [200, 200]
    assert {body["revision"] for _status, body in repeated_results} == {"6"}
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
        (host_headers, first_entry["id"], "6", 1, uuid4()),
        (second_headers, first_entry["id"], "6", -1, uuid4()),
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
    assert conflict["error"]["details"]["currentRevision"] == "9"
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
    _join_room(client, room_id, author_headers)
    _join_room(client, room_id, other_headers)
    song_id = _song_ids(engine)[0]
    suggestion_operation = uuid4()
    suggested = _suggest(
        client,
        room_id,
        author_headers,
        song_id,
        "3",
        operation_id=suggestion_operation,
    )
    assert suggested.status_code == 200
    entry = suggested.json()["items"][0]
    suggestion_retry = _suggest(
        client,
        room_id,
        author_headers,
        song_id,
        "3",
        operation_id=suggestion_operation,
    )
    assert suggestion_retry.status_code == 200
    assert suggestion_retry.json()["revision"] == "4"
    assert [item["id"] for item in suggestion_retry.json()["items"]] == [
        entry["id"]
    ]
    duplicate = _suggest(client, room_id, host_headers, song_id, "4")
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "DUPLICATE_SONG"
    voted = _vote(client, room_id, entry["id"], other_headers, 1, "4")
    assert voted.status_code == 200

    denied = client.request(
        "DELETE",
        f"/api/v1/rooms/{room_id}/queue/{entry['id']}",
        headers=other_headers,
        json={"expectedRevision": "5", "operationId": str(uuid4())},
    )
    assert denied.status_code == 403
    removed = client.request(
        "DELETE",
        f"/api/v1/rooms/{room_id}/queue/{entry['id']}",
        headers=author_headers,
        json={"expectedRevision": "5", "operationId": str(uuid4())},
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["items"] == []

    resuggested = _suggest(client, room_id, host_headers, song_id, "6")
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
    again = _suggest(client, room_id, author_headers, song_id, "8")
    assert again.status_code == 200, again.text
    assert [item["insertionOrder"] for item in again.json()["items"]] == [2]
    another = _suggest(
        client, room_id, author_headers, _song_ids(engine)[1], "9"
    )
    assert another.status_code == 200
    host_removal = client.request(
        "DELETE",
        f"/api/v1/rooms/{room_id}/queue/{another.json()['items'][-1]['id']}",
        headers=host_headers,
        json={"expectedRevision": "10", "operationId": str(uuid4())},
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
    public_denied = _suggest(
        client, public["id"], stranger_headers, _song_ids(engine)[0], "1"
    )
    assert public_denied.status_code == 403
    assert public_denied.json()["error"]["code"] == "ROOM_JOIN_REQUIRED"
    public_joined = _join_room(client, public["id"], stranger_headers)
    public_entry = _suggest(
        client,
        public["id"],
        stranger_headers,
        _song_ids(engine)[0],
        public_joined["revision"],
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
    invitee_room = _join_room(client, private_id, invitee_headers)
    private_entry = _suggest(
        client,
        private_id,
        invitee_headers,
        _song_ids(engine)[1],
        invitee_room["revision"],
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
        client,
        private_id,
        invitee_headers,
        _song_ids(engine)[2],
        current_snapshot.json()["revision"],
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

    host_snapshot = client.get(
        f"/api/v1/rooms/{private_id}", headers=host_headers
    )
    assert host_snapshot.status_code == 200
    ended = client.post(
        f"/api/v1/rooms/{private_id}/end",
        headers=host_headers,
        json={
            "expectedRevision": host_snapshot.json()["revision"],
            "operationId": str(uuid4()),
        },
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
    joined = _join_room(client, room_id, voter_headers)
    with client.websocket_connect(
        f"/api/v1/rooms/{room_id}/events?afterRevision={joined['revision']}",
        headers=voter_headers,
    ) as websocket:
        suggested = _suggest(
            client, room_id, host_headers, _song_ids(engine)[0], joined["revision"]
        )
        assert suggested.status_code == 200
        event = websocket.receive_json()
        assert event["type"] == "room.queue.updated"
        assert event["revision"] == "3"
        assert event["payload"] == {"change": "queue"}
        assert "myVote" not in event["payload"]
        assert "score" not in event["payload"]
        entry_id = suggested.json()["items"][0]["id"]
        voted = _vote(
            client, room_id, entry_id, voter_headers, 1, "3"
        )
        assert voted.status_code == 200
        vote_event = websocket.receive_json()
        assert vote_event["type"] == "room.queue.updated"
        assert vote_event["revision"] == "4"
        assert vote_event["payload"] == {"change": "queue"}
        host_snapshot = client.get(
            f"/api/v1/rooms/{room_id}/queue", headers=host_headers
        )
        assert host_snapshot.json()["items"][0]["score"] == 1
        assert host_snapshot.json()["items"][0]["myVote"] == 0
        assert voted.json()["items"][0]["myVote"] == 1

    with client.websocket_connect(
        f"/api/v1/rooms/{room_id}/events?afterRevision={joined['revision']}",
        headers=voter_headers,
    ) as websocket:
        resync = websocket.receive_json()
        assert resync["type"] == "room.resync_required"
        assert resync["revision"] == "4"


def test_host_playback_commands_empty_queue_and_failure_ack(queue_api):
    client, delivery, engine, _app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "playback-host-controls@example.com"
    )
    _participant_id, participant_headers = _create_user(
        client, delivery, "playback-participant-controls@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]

    idle = client.get(
        f"/api/v1/rooms/{room_id}/playback", headers=participant_headers
    )
    assert idle.status_code == 200
    assert idle.json()["status"] == "idle"
    assert idle.json()["currentEntryId"] is None
    empty_play = _playback_command(client, room_id, host_headers, "play", "1")
    assert empty_play.status_code == 409
    assert empty_play.json()["error"]["code"] == "QUEUE_EMPTY"

    joined = _join_room(client, room_id, participant_headers)
    songs = _song_ids(engine)
    suggested = _suggest(
        client, room_id, participant_headers, songs[0], joined["revision"]
    )
    assert suggested.status_code == 200
    entry_id = suggested.json()["items"][0]["id"]
    denied = _playback_command(client, room_id, participant_headers, "play", "3")
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "FORBIDDEN"
    stale = _playback_command(client, room_id, host_headers, "play", "1")
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "REVISION_CONFLICT"

    started = _playback_command(client, room_id, host_headers, "play", "3")
    assert started.status_code == 200, started.text
    assert started.json()["status"] == "starting"
    assert started.json()["currentEntryId"] == entry_id
    transition_id = started.json()["transitionId"]
    failed = _playback_command(
        client,
        room_id,
        host_headers,
        "acknowledge",
        started.json()["revision"],
        transitionId=transition_id,
        result="failed",
        failureCode="DEVICE_UNAVAILABLE",
    )
    assert failed.status_code == 200, failed.text
    assert failed.json()["status"] == "error"
    assert failed.json()["failureCode"] == "DEVICE_UNAVAILABLE"
    assert failed.json()["currentEntryId"] == entry_id

    retry_start = _playback_command(
        client, room_id, host_headers, "play", failed.json()["revision"]
    )
    assert retry_start.status_code == 200, retry_start.text
    assert retry_start.json()["status"] == "starting"
    assert retry_start.json()["transitionId"] != transition_id
    confirmed = _playback_command(
        client,
        room_id,
        host_headers,
        "acknowledge",
        retry_start.json()["revision"],
        transitionId=retry_start.json()["transitionId"],
        result="started",
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["status"] == "playing"
    active_transition_id = confirmed.json()["transitionId"]
    mid_track_failure = _playback_command(
        client,
        room_id,
        host_headers,
        "acknowledge",
        confirmed.json()["revision"],
        transitionId=active_transition_id,
        result="failed",
        failureCode="AUDIO_STREAM_INTERRUPTED",
    )
    assert mid_track_failure.status_code == 200, mid_track_failure.text
    assert mid_track_failure.json()["status"] == "error"
    assert mid_track_failure.json()["currentEntryId"] == entry_id
    assert mid_track_failure.json()["failureCode"] == "AUDIO_STREAM_INTERRUPTED"
    assert mid_track_failure.json()["transitionId"] is None

    stale_completion = _playback_command(
        client,
        room_id,
        host_headers,
        "complete",
        mid_track_failure.json()["revision"],
        entryId=entry_id,
        transitionId=active_transition_id,
    )
    assert stale_completion.status_code == 409
    assert stale_completion.json()["error"]["code"] == "STALE_TRANSITION"

    retry_start = _playback_command(
        client, room_id, host_headers, "play", mid_track_failure.json()["revision"]
    )
    assert retry_start.status_code == 200, retry_start.text
    assert retry_start.json()["status"] == "starting"
    assert retry_start.json()["transitionId"] != active_transition_id
    assert retry_start.json()["positionMs"] == 0
    confirmed = _playback_command(
        client,
        room_id,
        host_headers,
        "acknowledge",
        retry_start.json()["revision"],
        transitionId=retry_start.json()["transitionId"],
        result="started",
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["status"] == "playing"

    with Session(engine) as db:
        song_duration = db.scalar(
            select(Song.duration_ms).where(Song.id == songs[0])
        )
    assert song_duration is not None
    invalid_seek = _playback_command(
        client,
        room_id,
        host_headers,
        "seek",
        confirmed.json()["revision"],
        positionMs=song_duration + 1,
    )
    assert invalid_seek.status_code == 422
    assert invalid_seek.json()["error"]["code"] == "INVALID_POSITION"
    seek = _playback_command(
        client,
        room_id,
        host_headers,
        "seek",
        confirmed.json()["revision"],
        positionMs=1500,
    )
    assert seek.status_code == 200, seek.text
    assert 1500 <= seek.json()["positionMs"] < 2000
    paused = _playback_command(
        client, room_id, host_headers, "pause", seek.json()["revision"]
    )
    assert paused.status_code == 200, paused.text
    assert paused.json()["status"] == "paused"
    resume_start = _playback_command(
        client, room_id, host_headers, "play", paused.json()["revision"]
    )
    assert resume_start.status_code == 200, resume_start.text
    assert resume_start.json()["positionMs"] >= paused.json()["positionMs"]
    resumed = _playback_command(
        client,
        room_id,
        host_headers,
        "acknowledge",
        resume_start.json()["revision"],
        transitionId=resume_start.json()["transitionId"],
        result="started",
    )
    assert resumed.status_code == 200, resumed.text
    assert resumed.json()["status"] == "playing"
    assert resumed.json()["positionMs"] >= paused.json()["positionMs"]
    denied_remove = client.post(
        f"/api/v1/rooms/{room_id}/playback/remove/{entry_id}",
        headers=participant_headers,
        json={
            "expectedRevision": resumed.json()["revision"],
            "operationId": str(uuid4()),
        },
    )
    assert denied_remove.status_code == 403
    removed = client.post(
        f"/api/v1/rooms/{room_id}/playback/remove/{entry_id}",
        headers=host_headers,
        json={
            "expectedRevision": resumed.json()["revision"],
            "operationId": str(uuid4()),
        },
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["status"] == "idle"
    assert removed.json()["currentEntryId"] is None


def test_duplicate_completion_and_concurrent_skip_advance_once(queue_api):
    client, delivery, engine, app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "playback-completion-host@example.com"
    )
    room = _create_room(client, host_headers)
    room_id = room["id"]
    songs = _song_ids(engine)
    _suggest(client, room_id, host_headers, songs[0], "1")
    _suggest(client, room_id, host_headers, songs[1], "2")
    start = _playback_command(client, room_id, host_headers, "play", "3")
    ack = _playback_command(
        client,
        room_id,
        host_headers,
        "acknowledge",
        start.json()["revision"],
        transitionId=start.json()["transitionId"],
        result="started",
    )
    completion_id = uuid4()
    completion_fields = {
        "entryId": ack.json()["currentEntryId"],
        "transitionId": ack.json()["transitionId"],
    }
    complete = _playback_command(
        client,
        room_id,
        host_headers,
        "complete",
        ack.json()["revision"],
        operation_id=completion_id,
        **completion_fields,
    )
    assert complete.status_code == 200, complete.text
    retry = _playback_command(
        client,
        room_id,
        host_headers,
        "complete",
        ack.json()["revision"],
        operation_id=completion_id,
        **completion_fields,
    )
    assert retry.status_code == 200, retry.text
    assert retry.json()["revision"] == complete.json()["revision"]
    assert retry.json()["currentEntryId"] != completion_fields["entryId"]
    stale_completion = _playback_command(
        client,
        room_id,
        host_headers,
        "complete",
        complete.json()["revision"],
        **completion_fields,
    )
    assert stale_completion.status_code == 409
    assert stale_completion.json()["error"]["code"] == "STALE_TRANSITION"

    second_room = _create_room(client, host_headers, name="Concurrent playback")
    second_room_id = second_room["id"]
    _suggest(client, second_room_id, host_headers, songs[0], "1")
    _suggest(client, second_room_id, host_headers, songs[1], "2")
    second_start = _playback_command(
        client, second_room_id, host_headers, "play", "3"
    )
    second_ack = _playback_command(
        client,
        second_room_id,
        host_headers,
        "acknowledge",
        second_start.json()["revision"],
        transitionId=second_start.json()["transitionId"],
        result="started",
    )
    current_revision = second_ack.json()["revision"]
    complete_request = {
        "expectedRevision": current_revision,
        "operationId": str(uuid4()),
        "entryId": second_ack.json()["currentEntryId"],
        "transitionId": second_ack.json()["transitionId"],
    }
    skip_request = {
        "expectedRevision": current_revision,
        "operationId": str(uuid4()),
    }

    def send(command: str, payload: dict) -> tuple[int, dict]:
        with TestClient(app, raise_server_exceptions=True) as concurrent_client:
            response = concurrent_client.post(
                f"/api/v1/rooms/{second_room_id}/playback/{command}",
                headers=host_headers,
                json=payload,
            )
        return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda item: send(*item),
                [("complete", complete_request), ("skip", skip_request)],
            )
        )
    assert sorted(status for status, _body in results) == [200, 409]
    conflict = next(body for status, body in results if status == 409)
    assert conflict["error"]["code"] == "REVISION_CONFLICT"
    with Session(engine) as db:
        entries = list(
            db.scalars(
                select(QueueEntry)
                .where(QueueEntry.room_id == UUID(second_room_id))
                .order_by(QueueEntry.insertion_order)
            ).all()
        )
    assert [entry.status for entry in entries] == ["played", "current"]


def test_ended_playback_and_ended_room_are_explicit(queue_api):
    client, delivery, _engine, _app = queue_api
    _host_id, host_headers = _create_user(
        client, delivery, "playback-ended-host@example.com"
    )
    room = _create_room(client, host_headers)
    ended_playback = _playback_command(
        client, room["id"], host_headers, "end", "1"
    )
    assert ended_playback.status_code == 200
    assert ended_playback.json()["status"] == "ended"
    restart = _playback_command(
        client, room["id"], host_headers, "play", ended_playback.json()["revision"]
    )
    assert restart.status_code == 409
    assert restart.json()["error"]["code"] == "PLAYBACK_ENDED"

    second_room = _create_room(client, host_headers, name="Ended room")
    room_end = client.post(
        f"/api/v1/rooms/{second_room['id']}/end",
        headers=host_headers,
        json={"expectedRevision": "1", "operationId": str(uuid4())},
    )
    assert room_end.status_code == 200
    snapshot = client.get(
        f"/api/v1/rooms/{second_room['id']}/playback", headers=host_headers
    )
    assert snapshot.status_code == 200
    assert snapshot.json()["status"] == "ended"
    rejected = _playback_command(
        client, second_room["id"], host_headers, "play", "2"
    )
    assert rejected.status_code == 409
    assert rejected.json()["error"]["code"] == "ROOM_ENDED"


def test_playback_realtime_revision_order_and_host_session_revocation(queue_api):
    client, delivery, engine, app = queue_api
    host_id, host_headers = _create_user(
        client, delivery, "playback-realtime-host@example.com"
    )
    second_login = client.post(
        "/api/v1/auth/login",
        json={
            "email": "playback-realtime-host@example.com",
            "password": "queue-test-password",
        },
    )
    assert second_login.status_code == 200
    second_headers = {
        "Authorization": f"Bearer {second_login.json()['accessToken']}"
    }
    room = _create_room(client, host_headers)
    room_id = room["id"]
    songs = _song_ids(engine)

    with client.websocket_connect(
        f"/api/v1/rooms/{room_id}/events?afterRevision=1",
        headers=host_headers,
    ) as websocket:
        first = _suggest(client, room_id, host_headers, songs[0], "1")
        assert first.status_code == 200
        event_one = websocket.receive_json()
        assert event_one["type"] == "room.queue.updated"
        assert event_one["revision"] == "2"

        second = _suggest(client, room_id, host_headers, songs[1], "2")
        assert second.status_code == 200
        event_two = websocket.receive_json()
        assert event_two["type"] == "room.queue.updated"
        assert event_two["revision"] == "3"

        start = _playback_command(client, room_id, host_headers, "play", "3")
        assert start.status_code == 200
        event_three = websocket.receive_json()
        assert event_three["type"] == "room.playback.updated"
        assert event_three["revision"] == "4"
        assert event_three["payload"] == {"change": "playback"}
        start_snapshot = client.get(
            f"/api/v1/rooms/{room_id}/playback", headers=second_headers
        )
        assert start_snapshot.status_code == 200
        assert start_snapshot.json()["status"] == "starting"
        assert start_snapshot.json()["revision"] == event_three["revision"]

        acknowledged = _playback_command(
            client,
            room_id,
            host_headers,
            "acknowledge",
            event_three["revision"],
            transitionId=start.json()["transitionId"],
            result="started",
        )
        assert acknowledged.status_code == 200
        event_four = websocket.receive_json()
        assert event_four["type"] == "room.playback.updated"
        assert event_four["revision"] == "5"
        playing_snapshot = client.get(
            f"/api/v1/rooms/{room_id}/playback", headers=second_headers
        )
        assert playing_snapshot.status_code == 200
        assert playing_snapshot.json()["status"] == "playing"
        assert playing_snapshot.json()["revision"] == event_four["revision"]

        access_token = host_headers["Authorization"].removeprefix("Bearer ")
        digest = keyed_digest(get_settings(), "access-token", access_token)
        with Session(engine) as db:
            auth_session = db.scalar(
                select(AuthSession).where(AuthSession.access_token_digest == digest)
            )
            assert auth_session is not None
            auth_session.revoked_at = utc_now()
            db.commit()

        denied = client.get(
            f"/api/v1/rooms/{room_id}/playback", headers=host_headers
        )
        assert denied.status_code == 401
        assert denied.json()["error"]["code"] == "SESSION_REVOKED"
        third = _suggest(client, room_id, second_headers, songs[2], "5")
        assert third.status_code == 200
        with pytest.raises(WebSocketDisconnect):
            websocket.receive_json()

    assert str(host_id) == room["hostAccountId"]
