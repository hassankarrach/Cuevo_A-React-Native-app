import asyncio
import json

from fastapi import WebSocket
from starlette.websockets import WebSocketState


_INITIAL_AUTH_TIMEOUT_SECONDS = 5
_MAX_INITIAL_AUTH_MESSAGE_BYTES = 512
_MAX_ACCESS_TOKEN_LENGTH = 128


async def receive_initial_access_token(websocket: WebSocket) -> str | None:
    try:
        message = await asyncio.wait_for(
            websocket.receive(),
            timeout=_INITIAL_AUTH_TIMEOUT_SECONDS,
        )
    except TimeoutError:
        return None

    if message["type"] == "websocket.disconnect":
        return None

    raw_message = message.get("text")
    if (
        message["type"] != "websocket.receive"
        or raw_message is None
        or len(raw_message.encode("utf-8")) > _MAX_INITIAL_AUTH_MESSAGE_BYTES
    ):
        return None

    try:
        payload = json.loads(raw_message)
    except json.JSONDecodeError:
        return None

    if (
        not isinstance(payload, dict)
        or set(payload) != {"type", "accessToken"}
        or payload.get("type") != "auth"
        or not isinstance(payload.get("accessToken"), str)
    ):
        return None

    access_token = payload["accessToken"].strip()
    if not access_token or len(access_token) > _MAX_ACCESS_TOKEN_LENGTH:
        return None
    return access_token


async def close_unauthenticated(websocket: WebSocket) -> None:
    if (
        websocket.application_state == WebSocketState.CONNECTED
        and websocket.client_state == WebSocketState.CONNECTED
    ):
        await websocket.close(code=4401)
