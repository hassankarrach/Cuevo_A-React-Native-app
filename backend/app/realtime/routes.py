import asyncio
import hmac
import re
from typing import Annotated
from uuid import UUID

import psycopg
from fastapi import APIRouter, Path, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth.models import AuthSession
from app.auth.security import keyed_digest, utc_now
from app.auth.websocket import close_unauthenticated, receive_initial_access_token
from app.core.audit import log_websocket_connection
from app.core.origins import parse_origin_allowlist, websocket_origin_allowed
from app.core.config import Settings
from app.db.session import SessionLocal
from app.realtime.resources import postgres_conninfo


router = APIRouter(prefix="/api/v1/realtime", tags=["realtime"])
_OPAQUE_CURSOR_PATTERN = re.compile(r"^v1\.([0-9a-f-]{36})\.([0-9]{1,19})\.([0-9a-f]{64})$")
_HEARTBEAT_SECONDS = 25
_OUTBOX_SCAN_SECONDS = 1
_SEND_TIMEOUT_SECONDS = 10


def _credentials(
    websocket: WebSocket,
    db: Session,
    access_token: str | None,
) -> tuple[UUID, UUID, str] | None:
    if access_token is None:
        scheme, _, access_token = websocket.headers.get("authorization", "").partition(" ")
        if scheme.lower() != "bearer":
            return None
    if not access_token or len(access_token) > 128:
        return None
    digest = keyed_digest(
        websocket.app.state.settings, "access-token", access_token.strip()
    )
    result = db.execute(
        text("""
            SELECT s.id AS session_id, s.account_id, s.access_token_digest,
                   s.revoked_at, s.access_expires_at, s.absolute_expires_at
            FROM auth_sessions s
            JOIN accounts a ON a.id = s.account_id
            WHERE s.access_token_digest = :digest
        """),
        {"digest": digest},
    ).mappings().first()
    if result is None:
        return None
    now = utc_now()
    if (
        result["revoked_at"] is not None
        or result["access_expires_at"] <= now
        or result["absolute_expires_at"] <= now
    ):
        return None
    return result["account_id"], result["session_id"], digest


async def _send(websocket: WebSocket, event: dict[str, object]) -> bool:
    try:
        await asyncio.wait_for(websocket.send_json(event), _SEND_TIMEOUT_SECONDS)
        return True
    except (TimeoutError, WebSocketDisconnect):
        try:
            await websocket.close(code=1013)
        except RuntimeError:
            pass
        return False


def _encode_cursor(settings: Settings, account_id: UUID, cursor: int) -> str:
    signature = keyed_digest(
        settings, "account-stream-cursor", f"{account_id}:{cursor}"
    )
    return f"v1.{account_id}.{cursor}.{signature}"


def _decode_cursor(
    settings: Settings, account_id: UUID, value: str
) -> tuple[int, bool] | None:
    match = _OPAQUE_CURSOR_PATTERN.fullmatch(value)
    if match is None:
        return None
    cursor_account = UUID(match.group(1))
    cursor = int(match.group(2))
    expected = keyed_digest(
        settings, "account-stream-cursor", f"{cursor_account}:{cursor}"
    )
    if not hmac.compare_digest(match.group(3), expected):
        return None
    return cursor, cursor_account == account_id


def _account_events(db: Session, account_id: UUID, after: int) -> list[dict[str, object]]:
    return list(db.execute(
        text("""
            SELECT cursor, stream FROM account_stream_events
            WHERE account_id = :account_id AND cursor > :after
            ORDER BY cursor LIMIT 501
        """),
        {"account_id": account_id, "after": after},
    ).mappings().all())


def _latest_cursor(db: Session, account_id: UUID) -> int:
    value = db.scalar(
        text("SELECT cursor FROM account_stream_cursors WHERE account_id = :account_id"),
        {"account_id": account_id},
    )
    return int(value or 0)


def _session_active(session_id: UUID, account_id: UUID, digest: str) -> bool:
    with SessionLocal() as db:
        session = db.get(AuthSession, session_id)
        now = utc_now()
        return bool(
            session is not None
            and session.account_id == account_id
            and session.revoked_at is None
            and session.access_expires_at > now
            and session.absolute_expires_at > now
            and session.access_token_digest == digest
        )


@router.websocket("/events")
async def account_events(
    websocket: WebSocket,
    after: Annotated[str | None, Query(max_length=128)] = None,
) -> None:
    """Account-scoped, durable invalidation stream for private client state."""
    origins = parse_origin_allowlist(websocket.app.state.settings.websocket_allowed_origins)
    origin = websocket.headers.get("origin")
    if not websocket_origin_allowed(origin, origins):
        await websocket.close(code=4403)
        return
    has_header = "authorization" in websocket.headers
    browser_auth = not has_header and origin is not None
    if not browser_auth and not has_header:
        await websocket.close(code=4401)
        return
    access_token = None
    if browser_auth:
        await websocket.accept()
        access_token = await receive_initial_access_token(websocket)
        if access_token is None:
            await close_unauthenticated(websocket)
            return

    with SessionLocal() as db:
        credentials = _credentials(websocket, db, access_token)
        if credentials is None:
            await websocket.close(code=4401)
            return
        account_id, session_id, digest = credentials
    if not browser_auth:
        await websocket.accept()
    log_websocket_connection(websocket, str(account_id), "WS /api/v1/realtime/events")

    settings = websocket.app.state.settings
    database_url = (
        settings.test_database_url
        if settings.environment == "test" and settings.test_database_url is not None
        else settings.database_url
    )
    conninfo = postgres_conninfo(database_url)
    try:
        async with await psycopg.AsyncConnection.connect(conninfo, autocommit=True) as conn:
            await conn.execute("LISTEN cuevo_account_events")
            notify_task = asyncio.create_task(
                conn.notifies(timeout=None, stop_after=1).__anext__()
            )
            with SessionLocal() as db:
                current_cursor = _latest_cursor(db, account_id)
                decoded = _decode_cursor(settings, account_id, after) if after else None
                if after is not None and decoded is None:
                    await websocket.close(code=4400)
                    return
                cursor = decoded[0] if decoded is not None and decoded[1] else current_cursor
                if decoded is None or not decoded[1] or cursor > current_cursor:
                    cursor = current_cursor
                    if not await _send(websocket, {
                        "type": "account.resync_required",
                        "eventId": _encode_cursor(settings, account_id, cursor),
                        "cursor": _encode_cursor(settings, account_id, cursor),
                    }):
                        return
            next_heartbeat = asyncio.get_running_loop().time() + _HEARTBEAT_SECONDS
            next_scan = asyncio.get_running_loop().time() + _OUTBOX_SCAN_SECONDS
            receive_task = asyncio.create_task(websocket.receive())
            try:
                while True:
                    with SessionLocal() as db:
                        rows = _account_events(db, account_id, cursor)
                    if len(rows) > 500:
                        with SessionLocal() as db:
                            cursor = _latest_cursor(db, account_id)
                        if not await _send(websocket, {
                            "type": "account.resync_required",
                            "eventId": _encode_cursor(settings, account_id, cursor),
                            "cursor": _encode_cursor(settings, account_id, cursor),
                        }):
                            return
                    else:
                        for row in rows:
                            cursor = int(row["cursor"])
                            if not await _send(websocket, {
                                "type": "account.invalidated",
                                "stream": row["stream"],
                                "eventId": _encode_cursor(settings, account_id, cursor),
                                "cursor": _encode_cursor(settings, account_id, cursor),
                            }):
                                return

                    now = asyncio.get_running_loop().time()
                    remaining = max(0.0, min(next_heartbeat, next_scan) - now)
                    done, _pending = await asyncio.wait(
                        {receive_task, notify_task},
                        timeout=remaining,
                        return_when=asyncio.FIRST_COMPLETED,
                    )
                    if notify_task in done:
                        try:
                            notify_task.result()
                        except StopAsyncIteration:
                            await websocket.close(code=1013)
                            return
                        notify_task = asyncio.create_task(
                            conn.notifies(timeout=None, stop_after=1).__anext__()
                        )
                    if receive_task in done:
                        message = receive_task.result()
                        if message["type"] == "websocket.disconnect":
                            return
                        receive_task = asyncio.create_task(websocket.receive())
                    if asyncio.get_running_loop().time() >= next_heartbeat:
                        if not _session_active(session_id, account_id, digest):
                            await websocket.close(code=4401)
                            return
                        if not await _send(websocket, {"type": "heartbeat"}):
                            return
                        next_heartbeat = asyncio.get_running_loop().time() + _HEARTBEAT_SECONDS
                    if asyncio.get_running_loop().time() >= next_scan:
                        next_scan = asyncio.get_running_loop().time() + _OUTBOX_SCAN_SECONDS
            finally:
                receive_task.cancel()
                notify_task.cancel()
                await asyncio.gather(receive_task, notify_task, return_exceptions=True)
    except (psycopg.Error, StopAsyncIteration):
        try:
            await websocket.close(code=1013)
        except RuntimeError:
            pass
    except WebSocketDisconnect:
        return
