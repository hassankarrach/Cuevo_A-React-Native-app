import json
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID, uuid4


MAX_CLIENT_ACTION_BODY_BYTES = 1024
ASGIMessage = dict[str, Any]
Receive = Callable[[], Awaitable[ASGIMessage]]
Send = Callable[[ASGIMessage], Awaitable[None]]


class ClientActionBodyLimitMiddleware:
    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("path") != "/api/v1/actions":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers", []))
        content_length = headers.get(b"content-length", b"")
        if content_length.isdigit() and int(content_length) > MAX_CLIENT_ACTION_BODY_BYTES:
            await self._payload_too_large(scope, headers, send)
            return

        messages: list[ASGIMessage] = []
        body_size = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                break
            body_size += len(message.get("body", b""))
            if body_size > MAX_CLIENT_ACTION_BODY_BYTES:
                await self._payload_too_large(scope, headers, send)
                return
            messages.append(message)
            if not message.get("more_body", False):
                break

        async def replay_body() -> ASGIMessage:
            if messages:
                return messages.pop(0)
            return {"type": "http.request", "body": b"", "more_body": False}

        await self.app(scope, replay_body, send)

    @staticmethod
    async def _payload_too_large(
        scope: dict[str, Any],
        headers: dict[bytes, bytes],
        send: Send,
    ) -> None:
        state = scope.get("state", {})
        request_id = state.get("request_id")
        if not isinstance(request_id, str):
            supplied_request_id = headers.get(b"x-request-id", b"").decode(
                "latin-1", errors="ignore"
            )
            try:
                parsed_request_id = UUID(supplied_request_id)
                request_id = (
                    str(parsed_request_id)
                    if str(parsed_request_id) == supplied_request_id.lower()
                    else str(uuid4())
                )
            except (ValueError, AttributeError):
                request_id = str(uuid4())

        body = json.dumps(
            {
                "error": {
                    "code": "PAYLOAD_TOO_LARGE",
                    "message": "The request body is too large.",
                    "requestId": request_id,
                }
            }
        ).encode("utf-8")
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(body)).encode("ascii")),
                    (b"x-request-id", request_id.encode("ascii")),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})
