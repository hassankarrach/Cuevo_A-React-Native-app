import json
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.auth.email import InMemoryEmailDelivery
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_db_engine
from app.main import create_app
from app.realtime.models import AccountStreamCursor, AccountStreamEvent


@pytest.fixture
def realtime_api():
    engine = get_db_engine()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    delivery = InMemoryEmailDelivery()
    config = get_settings().model_copy(
        update={"websocket_allowed_origins": "https://client.example"}
    )
    app = create_app(config, email_delivery=delivery)
    client = TestClient(app, raise_server_exceptions=False)
    try:
        yield client, delivery, engine
    finally:
        client.close()
        Base.metadata.drop_all(engine)


def _create_user(client, delivery, email: str):
    password = "realtime-test-password"
    registered = client.post(
        "/api/v1/auth/register", json={"email": email, "password": password}
    )
    assert registered.status_code == 201, registered.text
    challenge = registered.json()
    verified = client.post("/api/v1/auth/email/verify", json={
        "email": email, "challengeId": challenge["challengeId"],
        "code": delivery.messages[-1].code,
    })
    assert verified.status_code == 200, verified.text
    login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    return UUID(verified.json()["id"]), login.json()["accessToken"]


def _publish_for_account(engine, account_id: UUID, stream: str) -> None:
    with engine.begin() as connection:
        cursor = connection.execute(
            select(AccountStreamCursor.cursor).where(
                AccountStreamCursor.account_id == account_id
            )
        ).scalar_one_or_none()
        next_cursor = (cursor or 0) + 1
        if cursor is None:
            connection.execute(
                AccountStreamCursor.__table__.insert().values(
                    account_id=account_id, cursor=next_cursor
                )
            )
        else:
            connection.execute(
                AccountStreamCursor.__table__.update()
                .where(AccountStreamCursor.account_id == account_id)
                .values(cursor=next_cursor)
            )
        connection.execute(
            AccountStreamEvent.__table__.insert().values(
                account_id=account_id, cursor=next_cursor, stream=stream
            )
        )
        connection.execute(select(func.pg_notify(
            "cuevo_account_events",
            json.dumps({"accountId": str(account_id), "cursor": next_cursor, "stream": stream}),
        )))


def test_account_stream_is_private_resumable_and_content_free(realtime_api):
    client, delivery, engine = realtime_api
    alice_id, alice_token = _create_user(client, delivery, "stream-alice@example.com")
    bob_id, bob_token = _create_user(client, delivery, "stream-bob@example.com")

    with client.websocket_connect(
        "/api/v1/realtime/events", headers={"Authorization": f"Bearer {alice_token}"}
    ) as socket:
        initial = socket.receive_json()
        assert initial["type"] == "account.resync_required"
        assert initial["cursor"] == initial["eventId"]

        _publish_for_account(engine, bob_id, "notifications")
        _publish_for_account(engine, alice_id, "notifications")
        event = socket.receive_json()
        assert event["type"] == "account.invalidated"
        assert event["stream"] == "notifications"
        assert event["eventId"] == event["cursor"]
        assert "notification" not in event
        cursor = event["cursor"]

    _publish_for_account(engine, alice_id, "playlists")
    with client.websocket_connect(
        f"/api/v1/realtime/events?after={cursor}",
        headers={"Authorization": f"Bearer {alice_token}"},
    ) as socket:
        replay = socket.receive_json()
        assert replay["type"] == "account.invalidated"
        assert replay["stream"] == "playlists"

    with client.websocket_connect(
        f"/api/v1/realtime/events?after={cursor}",
        headers={"Authorization": f"Bearer {bob_token}"},
    ) as socket:
        switched = socket.receive_json()
        assert switched["type"] == "account.resync_required"
        assert switched["cursor"] != cursor


def test_browser_account_stream_uses_first_frame_auth(realtime_api):
    client, delivery, _engine = realtime_api
    _account_id, token = _create_user(client, delivery, "stream-browser@example.com")
    with client.websocket_connect(
        "/api/v1/realtime/events", headers={"Origin": "https://client.example"}
    ) as socket:
        socket.send_json({"type": "auth", "accessToken": token})
        event = socket.receive_json()
        assert event["type"] == "account.resync_required"

