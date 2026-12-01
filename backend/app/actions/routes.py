from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.actions.models import ClientActionLog
from app.actions.schemas import ClientActionRequest, ClientActionResponse
from app.auth.dependencies import Principal, current_principal
from app.auth.rate_limits import RateLimit, client_ip, enforce_rate_limits
from app.auth.security import utc_now
from app.core.config import Settings
from app.db.session import get_db


router = APIRouter(prefix="/api/v1/actions", tags=["actions"])


@router.post("", response_model=ClientActionResponse, status_code=201)
def ingest_client_action(
    body: ClientActionRequest,
    request: Request,
    principal: Annotated[Principal, Depends(current_principal)],
    db: Annotated[Session, Depends(get_db)],
) -> ClientActionResponse:
    request_id = getattr(request.state, "server_request_id", None)
    if not isinstance(request_id, str):
        raise RuntimeError("The server request ID middleware did not run.")

    settings: Settings = request.app.state.settings
    enforce_rate_limits(
        db,
        settings,
        request,
        [
            RateLimit(
                "client-action-account-minute",
                str(principal.account.id),
                settings.client_action_rate_limit_account_minute,
                60,
            ),
            RateLimit(
                "client-action-ip-minute",
                client_ip(request),
                settings.client_action_rate_limit_ip_minute,
                60,
            ),
        ],
        now=utc_now(),
    )
    event = ClientActionLog(
        actor_account_id=principal.account.id,
        request_id=UUID(request_id),
        action_name=body.action_name,
        client_platform=body.platform,
        client_device=body.device_model,
        client_app_version=body.app_version,
    )
    db.add(event)
    db.flush()
    return ClientActionResponse(event_id=event.id, received_at=event.created_at)
