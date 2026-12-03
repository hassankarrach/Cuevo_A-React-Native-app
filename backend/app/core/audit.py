import json
import logging
from uuid import uuid4

from fastapi import WebSocket

from app.api.request_ids import request_id_from_header
from app.core.client_metadata import client_metadata


logger = logging.getLogger("cuevo.audit")


def log_websocket_connection(
    websocket: WebSocket,
    actor_id: str,
    action: str,
) -> None:
    request_id = request_id_from_header(websocket.headers.get("X-Request-ID", ""))
    server_request_id = str(uuid4())
    platform, device, app_version = client_metadata(websocket.headers)
    fields = {
        "request_id": request_id,
        "server_request_id": server_request_id,
        "actor_id": actor_id,
        "action": action,
        "status_code": 101,
        "client_platform": platform,
        "client_device": device,
        "client_app_version": app_version,
    }
    logger.info(
        "websocket_connection %s",
        json.dumps(fields, separators=(",", ":"), sort_keys=True),
        extra=fields,
    )
