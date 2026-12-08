import json
import logging
import asyncio
from contextlib import asynccontextmanager, suppress
from typing import Callable
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import Response

from app.actions.routes import router as actions_router
from app.api.errors import (
    install_openapi_contract,
    register_exception_handlers,
    unexpected_error_response,
)
from app.api.request_ids import request_id_from_header
from app.api.routes.health import router as health_router
from app.api.routes.auth import router as auth_router
from app.api.routes.profiles import router as profiles_router
from app.notifications.routes import router as notifications_router
from app.catalog.routes import router as catalog_router
from app.playlists.routes import router as playlists_router
from app.playlists.realtime import PlaylistEventHub
from app.rooms.routes import router as rooms_router
from app.rooms.realtime import RoomEventHub
from app.subscriptions.routes import router as subscriptions_router
from app.realtime.routes import router as realtime_router
from app.realtime.resources import run_resource_listener
import app.realtime.models
from app.auth.email import EmailDelivery, SMTPEmailDelivery
from app.auth.google import VerifiedGoogleIdentity, verify_google_id_token
from app.core.config import Settings, get_settings
from app.core.client_metadata import client_metadata
from app.core.origins import parse_origin_allowlist
from app.core.request_limits import ClientActionBodyLimitMiddleware


logger = logging.getLogger("cuevo.audit")
logger.setLevel(logging.INFO)
if not logging.getLogger().handlers and not logger.handlers:
    logger.addHandler(logging.StreamHandler())


def create_app(
    settings: Settings | None = None,
    email_delivery: EmailDelivery | None = None,
    google_token_verifier: Callable[[str, str, str], VerifiedGoogleIdentity]
    | None = None,
) -> FastAPI:
    config = settings or get_settings()
    realtime_database_url = (
        config.test_database_url
        if config.environment == "test" and config.test_database_url is not None
        else config.database_url
    )
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        listener = asyncio.create_task(
            run_resource_listener(
                realtime_database_url,
                app.state.playlist_event_hub,
                app.state.room_event_hub,
            )
        )
        try:
            yield
        finally:
            listener.cancel()
            with suppress(asyncio.CancelledError):
                await listener

    app = FastAPI(
        title="Cuevo API",
        description=(
            "Cuevo is the repository name for the project specified as "
            "Music Room in the project subject."
        ),
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = config
    app.state.playlist_event_hub = PlaylistEventHub()
    app.state.room_event_hub = RoomEventHub()
    app.state.email_delivery = email_delivery or SMTPEmailDelivery(config)
    app.state.google_token_verifier = google_token_verifier or verify_google_id_token
    app.add_middleware(ClientActionBodyLimitMiddleware)

    @app.middleware("http")
    async def request_id_middleware(
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        request_id = request_id_from_header(request.headers.get("X-Request-ID", ""))
        request.state.request_id = request_id
        server_request_id = str(uuid4())
        request.state.server_request_id = server_request_id
        platform, device, app_version = client_metadata(request.headers)
        try:
            response = await call_next(request)
        except Exception as exc:
            response = unexpected_error_response(request, exc)
        response.headers["X-Request-ID"] = request_id
        route = request.scope.get("route")
        route_path = getattr(route, "path", "unmatched")
        log_fields = {
            "request_id": request_id,
            "server_request_id": server_request_id,
            "actor_id": str(
                getattr(request.state, "actor_account_id", "anonymous")
            ),
            "action": f"{request.method} {route_path}",
            "status_code": response.status_code,
            "client_platform": platform,
            "client_device": device,
            "client_app_version": app_version,
        }
        logger.info(
            "http_request %s",
            json.dumps(log_fields, separators=(",", ":"), sort_keys=True),
            extra=log_fields,
        )
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(parse_origin_allowlist(config.http_allowed_origins)),
        allow_credentials=False,
        allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Accept",
            "Authorization",
            "Content-Type",
            "X-Client-App-Version",
            "X-Client-Device",
            "X-Client-Platform",
            "X-Request-ID",
        ],
        expose_headers=["X-Request-ID"],
        max_age=600,
    )

    register_exception_handlers(app)
    install_openapi_contract(app)
    app.include_router(health_router)
    app.include_router(actions_router)
    app.include_router(auth_router)
    app.include_router(profiles_router)
    app.include_router(notifications_router)
    app.include_router(catalog_router)
    app.include_router(playlists_router)
    app.include_router(rooms_router)
    app.include_router(subscriptions_router)
    app.include_router(realtime_router)
    return app


app = create_app()
from uuid import uuid4
