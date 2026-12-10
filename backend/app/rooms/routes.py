import asyncio
import base64
import binascii
from datetime import UTC, datetime
from functools import lru_cache
from queue import Empty
import re
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    Depends,
    Path,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.errors import APIError
from app.auth.dependencies import Principal, current_principal
from app.auth.models import Account, AuthSession
from app.auth.rate_limits import RateLimit, client_ip, enforce_rate_limits
from app.auth.security import keyed_digest, utc_now
from app.auth.websocket import close_unauthenticated, receive_initial_access_token
from app.catalog.importer import AUDIUS_DEMO_DATA_PATH, load_catalog
from app.core.audit import log_websocket_connection
from app.core.origins import parse_origin_allowlist, websocket_origin_allowed
from app.catalog.models import Song
from app.db.session import SessionLocal, get_db
from app.notifications.service import DestinationReference, create_notification
from app.rooms.models import (
    QueueEntry,
    QueueVote,
    Room,
    RoomDiscoveryMapping,
    RoomEvent,
    RoomInvitation,
    RoomJoinCode,
    RoomMembership,
)
from app.rooms.realtime import RoomEventHub, RoomSubscription, closed_signal
from app.rooms.schemas import (
    PlaybackAcknowledgement,
    PlaybackCompletion,
    PlaybackMutation,
    PlaybackSeek,
    PlaybackSnapshot,
    RoomActivityResponse,
    QueueMutation,
    QueueSnapshot,
    QueueSuggestionCreate,
    QueueVoteSet,
    RoomCodeResponse,
    RoomCreate,
    RoomDetailResponse,
    RoomDiscoveryMappingResponse,
    RoomDiscoveryResponse,
    RoomEventResponse,
    RoomInvitationCreate,
    RoomInvitationListResponse,
    RoomInvitationRespond,
    RoomInvitationResponse,
    RoomJoinCodeRedeem,
    RoomJoinCodeResponse,
    RoomGenreListResponse,
    RoomListResponse,
    RoomMutation,
    RoomResponse,
    RoomUpdate,
)
from app.rooms.playback import (
    advance as advance_playback,
    check_operation as check_playback_operation,
    current_entry as current_playback_entry,
    next_entry as next_playback_entry,
    record_operation as record_playback_operation,
    require_host as require_playback_host,
    snapshot as playback_snapshot,
)
from app.rooms.service import (
    active_join_code,
    add_event,
    can_read,
    check_queue_operation,
    create_invitation_notification,
    get_room,
    invitation_response,
    is_accepted_invitee,
    issue_join_code,
    list_visible_rooms,
    not_found,
    record_join_code_failure,
    request_fingerprint,
    require_active_room,
    require_room_read,
    require_queue_policy_eligibility,
    require_queue_vote_eligibility,
    queue_snapshot,
    record_queue_operation,
    room_response,
    assert_expected_revision,
)


router = APIRouter(prefix="/api/v1/rooms", tags=["rooms"])
_PAGE_SIZE_DEFAULT = 20
_PAGE_SIZE_MAX = 50
_CURSOR_PATTERN = re.compile(r"^[0-9a-f-]{36}$")
_REVISION_PATTERN = re.compile(r"^[1-9][0-9]{0,17}$")
_DISCOVERY_LOOKUP_ACCOUNT_LIMIT = 30
_DISCOVERY_LOOKUP_IP_LIMIT = 120
_ROOM_ACTIVITY_TYPES = frozenset(
    {
        "room.created",
        "room.member.joined",
        "room.member.left",
        "room.invitation.updated",
        "room.queue.updated",
        "room.playback.updated",
        "room.updated",
        "room.ended",
    }
)


@lru_cache(maxsize=1)
def _room_genres() -> tuple[str, ...]:
    records = [*load_catalog(), *load_catalog(AUDIUS_DEMO_DATA_PATH)]
    return tuple(
        sorted(
            {name for record in records for _key, name in record.genres},
            key=str.casefold,
        )
    )


def _validated_room_genre(genre: str | None) -> str | None:
    if genre is None:
        return None
    available = {value.casefold(): value for value in _room_genres()}
    normalized = genre.strip().casefold()
    if normalized not in available:
        raise APIError(
            422,
            "INVALID_ROOM_GENRE",
            "Choose a genre from the song catalog or leave it unset.",
        )
    return available[normalized]


def _hub(request: Request) -> RoomEventHub:
    return request.app.state.room_event_hub


def _require_discovery_host(
    db: Session,
    room_id: UUID,
    account_id: UUID,
) -> Room:
    room = require_active_room(db, room_id, account_id)
    if room.host_account_id != account_id:
        raise APIError(403, "FORBIDDEN", "Only the room host may manage discovery.")
    return room


def _discovery_mapping_response(
    mapping: RoomDiscoveryMapping,
) -> RoomDiscoveryMappingResponse:
    return RoomDiscoveryMappingResponse(
        identifier=mapping.identifier,
        room_id=mapping.room_id,
    )


def _event_response(event: RoomEvent) -> RoomEventResponse:
    return RoomEventResponse(
        event_id=event.id,
        type=event.event_type,
        resource_id=event.room_id,
        revision=str(event.revision),
        occurred_at=event.occurred_at,
        operation_id=event.operation_id,
        actor_account_id=event.actor_account_id,
        payload=event.payload,
    )


def _event_dict(event: RoomEvent) -> dict[str, object]:
    response = _event_response(event)
    legacy_payload = {
        "room.created": {},
        "room.member.joined": {"change": "participants"},
        "room.member.left": {"change": "participants"},
        "room.queue.updated": {"change": "queue"},
        "room.playback.updated": {"change": "playback"},
        "room.updated": {"change": "room"},
        "room.invitation.updated": {"change": "invitation"},
    }.get(event.event_type, event.payload)
    response.payload = legacy_payload
    event_data = response.model_dump(mode="json", by_alias=True)
    event_data.pop("actorAccountId", None)
    return event_data


def _emit_after_commit(
    request: Request,
    db: Session,
    room_id: UUID,
    event: dict[str, object],
    *,
    close_after_publish: bool = False,
) -> None:
    def authorized(subscription: RoomSubscription) -> bool:
        auth_session = db.get(
            AuthSession, subscription.session_id, populate_existing=True
        )
        now = utc_now()
        if (
            auth_session is None
            or auth_session.revoked_at is not None
            or auth_session.access_expires_at <= now
            or auth_session.absolute_expires_at <= now
            or auth_session.access_token_digest
            != subscription.access_token_digest
        ):
            return False
        room = get_room(db, room_id)
        return room is not None and can_read(db, room, subscription.account_id)

    _hub(request).publish(
        room_id,
        event,
        authorized,
        close_after_publish=close_after_publish,
    )


def _commit_and_emit(
    request: Request,
    db: Session,
    room_id: UUID,
    event: RoomEvent | list[RoomEvent] | None,
    *,
    close_after_publish: bool = False,
) -> None:
    events = event if isinstance(event, list) else [event] if event is not None else []
    values = [_event_dict(item) for item in events]
    db.commit()
    for value in values:
        _emit_after_commit(
            request,
            db,
            room_id,
            value,
            close_after_publish=close_after_publish,
        )


def _decode_cursor(cursor: str | None, query: str | None) -> UUID | None:
    if cursor is None:
        return None
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        decoded = base64.b64decode(
            padded.encode("ascii"), altchars=b"-_", validate=True
        ).decode("ascii")
        version, fingerprint, after_id = decoded.split("\n")
        expected = request_fingerprint("room-list", {"query": query})
        if (
            version != "v1"
            or fingerprint != expected
            or not _CURSOR_PATTERN.fullmatch(after_id)
        ):
            raise ValueError
        return UUID(after_id)
    except (ValueError, UnicodeDecodeError, UnicodeEncodeError, binascii.Error) as exc:
        raise APIError(
            422,
            "INVALID_CURSOR",
            "The pagination cursor is invalid for this room search.",
        ) from exc


def _encode_cursor(room_id: UUID, query: str | None) -> str:
    fingerprint = request_fingerprint("room-list", {"query": query})
    raw = f"v1\n{fingerprint}\n{room_id}".encode("ascii")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _load_owned_invitation(
    db: Session,
    invitation_id: UUID,
    account_id: UUID,
) -> RoomInvitation:
    invitation = db.scalar(
        select(RoomInvitation).where(
            RoomInvitation.id == invitation_id,
            RoomInvitation.invitee_account_id == account_id,
        )
    )
    if invitation is None:
        raise not_found()
    return invitation


@router.post("", response_model=RoomDetailResponse, status_code=201)
def create_room(
    body: RoomCreate,
    request: Request,
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomDetailResponse:
    host_id = principal.account.id
    db.scalar(select(Account).where(Account.id == host_id).with_for_update())
    create_data = body.model_dump(mode="json", by_alias=True)
    if body.genre is None:
        create_data.pop("genre", None)
    fingerprint = request_fingerprint(
        "room.create", create_data
    )
    previous = db.scalar(
        select(Room).where(
            Room.host_account_id == host_id,
            Room.creation_operation_id == body.operation_id,
        )
    )
    if previous is not None:
        if previous.creation_fingerprint != fingerprint:
            raise APIError(
                409,
                "IDEMPOTENCY_CONFLICT",
                "The operation ID was already used for a different request.",
            )
        response = room_response(db, previous, host_id, detail=True)
        db.commit()
        return response
    if body.vote_eligibility == "invitees":
        raise APIError(
            403,
            "LICENSE_REQUIRED",
            "An invitees-only voting license is required for this policy.",
        )
    room = Room(
        host_account_id=host_id,
        name=body.name,
        description=body.description,
        genre=_validated_room_genre(body.genre),
        visibility=body.visibility,
        vote_eligibility=body.vote_eligibility,
        creation_operation_id=body.operation_id,
        creation_fingerprint=fingerprint,
    )
    db.add(room)
    db.flush()
    host_membership = RoomMembership(
        room_id=room.id,
        account_id=host_id,
        role="host",
    )
    room.memberships.append(host_membership)
    db.add(host_membership)
    event = RoomEvent(
        room_id=room.id,
        revision=room.revision,
        event_type="room.created",
        actor_account_id=host_id,
        operation_id=body.operation_id,
        payload={"activity": "room_created"},
    )
    db.add(event)
    db.flush()
    response = room_response(db, room, host_id, detail=True)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.get("", response_model=RoomListResponse)
def list_rooms(
    q: Annotated[str | None, Query(max_length=100)] = None,
    genre: Annotated[str | None, Query(max_length=80)] = None,
    limit: Annotated[int, Query(ge=1, le=_PAGE_SIZE_MAX)] = _PAGE_SIZE_DEFAULT,
    cursor: Annotated[str | None, Query(max_length=256)] = None,
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomListResponse:
    query = " ".join(q.split()).casefold() if q and q.strip() else None
    normalized_genre = _validated_room_genre(genre)
    cursor_query = (
        query
        if normalized_genre is None
        else f"{query or ''}\x1f{normalized_genre.casefold()}"
    )
    after_id = _decode_cursor(cursor, cursor_query)
    rows, has_more = list_visible_rooms(
        db,
        principal.account.id,
        query=query,
        genre=normalized_genre,
        after_id=after_id,
        limit=limit,
    )
    return RoomListResponse(
        items=[room_response(db, room, principal.account.id) for room in rows],
        next_cursor=_encode_cursor(rows[-1].id, cursor_query) if has_more else None,
    )


@router.get("/genres", response_model=RoomGenreListResponse)
def list_room_genres(
    principal: Principal = Depends(current_principal),
) -> RoomGenreListResponse:
    return RoomGenreListResponse(items=list(_room_genres()))


@router.post("/join-by-code", response_model=RoomCodeResponse)
def redeem_join_code(
    body: RoomJoinCodeRedeem,
    request: Request,
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomCodeResponse:
    settings = request.app.state.settings
    code = body.code
    join_code = active_join_code(db, settings, code)
    room = None
    if join_code is not None:
        room = get_room(db, join_code.room_id, lock=True)
    authorized = (
        room is not None
        and room.status == "active"
        and (
            room.visibility == "public"
            or is_accepted_invitee(db, room.id, principal.account.id)
        )
    )
    if not authorized or room is None:
        exceeded = record_join_code_failure(
            db,
            settings,
            account_id=principal.account.id,
            client_ip=request.client.host if request.client else "unknown",
        )
        if exceeded:
            raise APIError(
                429,
                "RATE_LIMITED",
                "Too many requests. Try again later.",
                retry_after_seconds=900,
            )
        raise not_found()
    if not any(
        item.account_id == principal.account.id for item in room.memberships
    ):
        member = RoomMembership(
            room_id=room.id,
            account_id=principal.account.id,
            role="member",
        )
        room.memberships.append(member)
        db.add(member)
        event = add_event(
            db,
            room,
            actor_id=principal.account.id,
            event_type="room.member.joined",
        )
    else:
        event = None
    response = RoomCodeResponse(
        joined=True,
        room=room_response(db, room, principal.account.id),
    )
    _commit_and_emit(request, db, room.id, event)
    return response


@router.get("/invitations", response_model=RoomInvitationListResponse)
def list_room_invitations(
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomInvitationListResponse:
    rows = db.scalars(
        select(RoomInvitation)
        .join(Room, Room.id == RoomInvitation.room_id)
        .where(
            RoomInvitation.invitee_account_id == principal.account.id,
            RoomInvitation.status == "pending",
        )
        .order_by(RoomInvitation.created_at.desc(), RoomInvitation.id.desc())
    ).all()
    return RoomInvitationListResponse(
        items=[invitation_response(row) for row in rows]
    )


@router.get("/{roomId}", response_model=RoomDetailResponse)
def get_room_snapshot(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomDetailResponse:
    room = require_room_read(db, room_id, principal.account.id)
    return room_response(db, room, principal.account.id, detail=True)


@router.get("/{roomId}/activity", response_model=RoomActivityResponse)
def list_room_activity(
    room_id: UUID = Path(alias="roomId"),
    before_revision: int | None = Query(default=None, ge=1, alias="beforeRevision"),
    limit: int = Query(default=20, ge=1, le=50),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomActivityResponse:
    room = require_room_read(db, room_id, principal.account.id)
    items: list[RoomEventResponse] = []
    cursor_revision = before_revision
    has_more = False

    while len(items) <= limit:
        statement = (
            select(RoomEvent)
            .where(
                RoomEvent.room_id == room.id,
                RoomEvent.event_type.in_(_ROOM_ACTIVITY_TYPES),
            )
            .order_by(RoomEvent.revision.desc())
            .limit(limit + 1)
        )
        if cursor_revision is not None:
            statement = statement.where(RoomEvent.revision < cursor_revision)
        batch = db.scalars(statement).all()
        if not batch:
            break
        for event in batch:
            cursor_revision = event.revision
            if (
                event.event_type == "room.queue.updated"
                and event.payload.get("activity")
                not in {"song_suggested", "song_suggestion_removed"}
            ):
                continue
            items.append(_event_response(event))
            if len(items) > limit:
                has_more = True
                break
        if has_more or len(batch) < limit + 1:
            break

    page = items[:limit]
    return RoomActivityResponse(
        items=page,
        next_cursor=str(page[-1].revision) if has_more and page else None,
    )


@router.get(
    "/{roomId}/invitations",
    response_model=RoomInvitationListResponse,
)
def list_outgoing_room_invitations(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomInvitationListResponse:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id != principal.account.id:
        raise APIError(403, "FORBIDDEN", "Only the room host may list invitations.")
    rows = db.scalars(
        select(RoomInvitation)
        .where(
            RoomInvitation.room_id == room.id,
            RoomInvitation.status == "pending",
        )
        .order_by(RoomInvitation.created_at.desc(), RoomInvitation.id.desc())
    ).all()
    return RoomInvitationListResponse(
        items=[invitation_response(row) for row in rows]
    )

@router.get("/discovery/{identifier}", response_model=RoomDiscoveryResponse)
def lookup_room_discovery(
    request: Request,
    identifier: UUID,
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomDiscoveryResponse:
    enforce_rate_limits(
        db,
        request.app.state.settings,
        request,
        [
            RateLimit(
                "room-discovery-account-minute",
                str(principal.account.id),
                _DISCOVERY_LOOKUP_ACCOUNT_LIMIT,
                60,
            ),
            RateLimit(
                "room-discovery-ip-minute",
                client_ip(request),
                _DISCOVERY_LOOKUP_IP_LIMIT,
                60,
            ),
        ],
        now=utc_now(),
    )
    row = db.execute(
        select(RoomDiscoveryMapping, Room)
        .join(Room, Room.id == RoomDiscoveryMapping.room_id)
        .where(
            RoomDiscoveryMapping.identifier == identifier,
            RoomDiscoveryMapping.revoked_at.is_(None),
        )
    ).one_or_none()
    if row is None:
        raise not_found()
    _mapping, room = row
    if room.status != "active" or not can_read(db, room, principal.account.id):
        raise not_found()
    return RoomDiscoveryResponse(
        room_id=room.id,
        name=room.name,
        description=room.description,
        genre=room.genre,
        visibility=room.visibility,
        status="active",
    )


@router.post(
    "/{roomId}/discovery",
    response_model=RoomDiscoveryMappingResponse,
)
def assign_room_discovery(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomDiscoveryMappingResponse:
    room = _require_discovery_host(db, room_id, principal.account.id)
    mapping = db.scalar(
        select(RoomDiscoveryMapping).where(
            RoomDiscoveryMapping.room_id == room.id
        )
    )
    if mapping is None:
        mapping = RoomDiscoveryMapping(room_id=room.id, identifier=uuid4())
        db.add(mapping)
    elif mapping.revoked_at is not None:
        mapping.identifier = uuid4()
        mapping.revoked_at = None
    return _discovery_mapping_response(mapping)


@router.post(
    "/{roomId}/discovery/rotate",
    response_model=RoomDiscoveryMappingResponse,
)
def rotate_room_discovery(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomDiscoveryMappingResponse:
    room = _require_discovery_host(db, room_id, principal.account.id)
    mapping = db.scalar(
        select(RoomDiscoveryMapping).where(
            RoomDiscoveryMapping.room_id == room.id
        )
    )
    if mapping is None:
        mapping = RoomDiscoveryMapping(room_id=room.id, identifier=uuid4())
        db.add(mapping)
    else:
        mapping.identifier = uuid4()
        mapping.revoked_at = None
    return _discovery_mapping_response(mapping)


@router.delete("/{roomId}/discovery", status_code=204)
def revoke_room_discovery(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> Response:
    room = _require_discovery_host(db, room_id, principal.account.id)
    mapping = db.scalar(
        select(RoomDiscoveryMapping).where(
            RoomDiscoveryMapping.room_id == room.id
        )
    )
    if mapping is not None and mapping.revoked_at is None:
        mapping.revoked_at = utc_now()
    return Response(status_code=204)


@router.get("/{roomId}/queue", response_model=QueueSnapshot)
def get_room_queue(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> QueueSnapshot:
    room = require_room_read(db, room_id, principal.account.id)
    return queue_snapshot(db, room, principal.account.id)


def _begin_playback_operation(
    db: Session,
    room: Room,
    *,
    actor_id: UUID,
    operation_id: UUID,
    expected_revision: str,
    kind: str,
    data: dict[str, object],
) -> tuple[str, PlaybackSnapshot | None]:
    fingerprint = request_fingerprint(kind, data)
    previous = check_playback_operation(
        db,
        room,
        actor_id=actor_id,
        operation_id=operation_id,
        fingerprint=fingerprint,
    )
    if previous is not None:
        response = playback_snapshot(db, room)
        db.commit()
        return previous.request_fingerprint, response
    assert_expected_revision(room, expected_revision)
    return fingerprint, None


def _finish_playback_operation(
    request: Request,
    db: Session,
    room: Room,
    *,
    actor_id: UUID,
    operation_id: UUID,
    fingerprint: str,
) -> PlaybackSnapshot:
    record_playback_operation(
        db,
        room,
        actor_id=actor_id,
        operation_id=operation_id,
        fingerprint=fingerprint,
    )
    event = add_event(
        db,
        room,
        actor_id=actor_id,
        operation_id=operation_id,
        event_type="room.playback.updated",
        payload={
            "activity": "playback_changed",
            "status": room.playback_status,
        },
    )
    response = playback_snapshot(db, room)
    _commit_and_emit(request, db, room.id, event)
    return response


def _require_current_playback(
    db: Session, room: Room
) -> QueueEntry:
    current = current_playback_entry(db, room)
    if current is None:
        raise APIError(409, "NO_CURRENT_TRACK", "There is no current track.")
    return current


def _playback_position_now(db: Session, room: Room) -> int:
    return playback_snapshot(db, room).position_ms


@router.get("/{roomId}/playback", response_model=PlaybackSnapshot)
def get_room_playback(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_room_read(db, room_id, principal.account.id)
    return playback_snapshot(db, room)


@router.post("/{roomId}/playback/play", response_model=PlaybackSnapshot)
def play_room_track(
    body: PlaybackMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_playback_host(room, principal.account.id)
    fingerprint, replay = _begin_playback_operation(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        expected_revision=body.expected_revision,
        kind="room.playback.play",
        data=body.model_dump(mode="json", by_alias=True),
    )
    if replay is not None:
        return replay
    if room.playback_status == "ended":
        raise APIError(409, "PLAYBACK_ENDED", "Playback has ended and cannot be restarted.")
    if room.playback_status == "playing":
        raise APIError(409, "PLAYBACK_ALREADY_PLAYING", "Playback is already active.")
    if room.playback_status == "starting":
        raise APIError(409, "PLAYBACK_START_PENDING", "A playback start is awaiting host acknowledgment.")
    current = current_playback_entry(db, room)
    if current is None:
        current = next_playback_entry(db, room)
        if current is None:
            raise APIError(409, "QUEUE_EMPTY", "There are no queued tracks to play.")
        current.status = "current"
    resume_position = (
        room.playback_position_ms if room.playback_status == "paused" else 0
    )
    room.playback_status = "starting"
    room.playback_position_ms = resume_position
    room.playback_updated_at = utc_now()
    room.playback_transition_id = uuid4()
    room.playback_error_code = None
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


@router.post("/{roomId}/playback/pause", response_model=PlaybackSnapshot)
def pause_room_track(
    body: PlaybackMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_playback_host(room, principal.account.id)
    fingerprint, replay = _begin_playback_operation(
        db, room, actor_id=principal.account.id, operation_id=body.operation_id,
        expected_revision=body.expected_revision, kind="room.playback.pause",
        data=body.model_dump(mode="json", by_alias=True),
    )
    if replay is not None:
        return replay
    _require_current_playback(db, room)
    if room.playback_status not in {"playing", "starting"}:
        raise APIError(409, "PLAYBACK_NOT_ACTIVE", "Playback is not active.")
    room.playback_position_ms = _playback_position_now(db, room)
    room.playback_status = "paused"
    room.playback_updated_at = utc_now()
    room.playback_transition_id = uuid4()
    room.playback_error_code = None
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


@router.post("/{roomId}/playback/seek", response_model=PlaybackSnapshot)
def seek_room_track(
    body: PlaybackSeek,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_playback_host(room, principal.account.id)
    fingerprint, replay = _begin_playback_operation(
        db, room, actor_id=principal.account.id, operation_id=body.operation_id,
        expected_revision=body.expected_revision, kind="room.playback.seek",
        data=body.model_dump(mode="json", by_alias=True),
    )
    if replay is not None:
        return replay
    current = _require_current_playback(db, room)
    if room.playback_status not in {"playing", "paused"}:
        raise APIError(409, "PLAYBACK_NOT_SEEKABLE", "The current playback state cannot be seeked.")
    song = db.get(Song, current.song_id)
    if song is None or body.position_ms > song.duration_ms:
        raise APIError(422, "INVALID_POSITION", "The position exceeds the current track duration.")
    room.playback_position_ms = body.position_ms
    room.playback_updated_at = utc_now()
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


def _advance_host_playback(
    request: Request,
    db: Session,
    room: Room,
    *,
    principal: Principal,
    body: PlaybackMutation,
    kind: str,
    data: dict[str, object],
    current_status: str,
) -> PlaybackSnapshot:
    require_playback_host(room, principal.account.id)
    fingerprint, replay = _begin_playback_operation(
        db, room, actor_id=principal.account.id, operation_id=body.operation_id,
        expected_revision=body.expected_revision, kind=kind, data=data,
    )
    if replay is not None:
        return replay
    if room.playback_status == "ended":
        raise APIError(409, "PLAYBACK_ENDED", "Playback has ended and cannot be restarted.")
    _require_current_playback(db, room)
    if room.playback_status not in {"starting", "playing", "paused", "error"}:
        raise APIError(409, "PLAYBACK_NOT_ACTIVE", "There is no active track to advance.")
    advance_playback(db, room, previous_status=current_status)
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


@router.post("/{roomId}/playback/skip", response_model=PlaybackSnapshot)
def skip_room_track(
    body: PlaybackMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    return _advance_host_playback(
        request, db, room, principal=principal, body=body,
        kind="room.playback.skip",
        data=body.model_dump(mode="json", by_alias=True), current_status="played",
    )


@router.post("/{roomId}/playback/complete", response_model=PlaybackSnapshot)
def complete_room_track(
    body: PlaybackCompletion,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_playback_host(room, principal.account.id)
    data = body.model_dump(mode="json", by_alias=True)
    fingerprint, replay = _begin_playback_operation(
        db, room, actor_id=principal.account.id, operation_id=body.operation_id,
        expected_revision=body.expected_revision, kind="room.playback.complete", data=data,
    )
    if replay is not None:
        return replay
    current = _require_current_playback(db, room)
    if (
        room.playback_status != "playing"
        or current.id != body.entry_id
        or room.playback_transition_id != body.transition_id
    ):
        raise APIError(409, "STALE_TRANSITION", "The completion does not match the current playback transition.")
    advance_playback(db, room)
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


@router.post("/{roomId}/playback/acknowledge", response_model=PlaybackSnapshot)
def acknowledge_room_playback(
    body: PlaybackAcknowledgement,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_playback_host(room, principal.account.id)
    data = body.model_dump(mode="json", by_alias=True)
    fingerprint, replay = _begin_playback_operation(
        db, room, actor_id=principal.account.id, operation_id=body.operation_id,
        expected_revision=body.expected_revision, kind="room.playback.acknowledge",
        data=data,
    )
    if replay is not None:
        return replay
    _require_current_playback(db, room)
    valid_status = (
        room.playback_status == "starting"
        if body.result == "started"
        else room.playback_status in {"starting", "playing"}
    )
    if not valid_status or room.playback_transition_id != body.transition_id:
        raise APIError(
            409,
            "STALE_TRANSITION",
            "The acknowledgment does not match the pending playback transition.",
        )
    if body.result == "failed" and room.playback_status == "playing":
        room.playback_position_ms = _playback_position_now(db, room)
    room.playback_status = "playing" if body.result == "started" else "error"
    room.playback_updated_at = utc_now()
    room.playback_error_code = body.failure_code if body.result == "failed" else None
    if body.result == "failed":
        room.playback_transition_id = None
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


@router.post("/{roomId}/playback/remove/{entryId}", response_model=PlaybackSnapshot)
def remove_playback_entry(
    body: PlaybackMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    entry_id: UUID = Path(alias="entryId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_playback_host(room, principal.account.id)
    data = body.model_dump(mode="json", by_alias=True) | {"entryId": str(entry_id)}
    fingerprint, replay = _begin_playback_operation(
        db, room, actor_id=principal.account.id, operation_id=body.operation_id,
        expected_revision=body.expected_revision, kind="room.playback.remove",
        data=data,
    )
    if replay is not None:
        return replay
    entry = db.scalar(
        select(QueueEntry)
        .where(QueueEntry.room_id == room.id, QueueEntry.id == entry_id)
        .with_for_update()
    )
    if entry is None:
        raise not_found()
    if entry.status == "current":
        entry.status = "removed"
        db.flush()
        if room.playback_status != "ended":
            following = next_playback_entry(db, room)
            if following is not None:
                following.status = "current"
            room.playback_status = "starting" if following is not None else "idle"
            room.playback_position_ms = 0
            room.playback_updated_at = utc_now()
            room.playback_transition_id = uuid4() if following is not None else None
            room.playback_error_code = None
    elif entry.status == "upcoming":
        entry.status = "removed"
    else:
        raise APIError(409, "QUEUE_ENTRY_NOT_UPCOMING", "Only current or upcoming entries can be removed.")
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


@router.post("/{roomId}/playback/end", response_model=PlaybackSnapshot)
def end_room_playback(
    body: PlaybackMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlaybackSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_playback_host(room, principal.account.id)
    fingerprint, replay = _begin_playback_operation(
        db, room, actor_id=principal.account.id, operation_id=body.operation_id,
        expected_revision=body.expected_revision, kind="room.playback.end",
        data=body.model_dump(mode="json", by_alias=True),
    )
    if replay is not None:
        return replay
    if room.playback_status == "ended":
        raise APIError(409, "PLAYBACK_ENDED", "Playback has already ended.")
    room.playback_position_ms = _playback_position_now(db, room)
    room.playback_status = "ended"
    room.playback_updated_at = utc_now()
    room.playback_transition_id = None
    room.playback_error_code = None
    return _finish_playback_operation(
        request, db, room, actor_id=principal.account.id,
        operation_id=body.operation_id, fingerprint=fingerprint,
    )


@router.post("/{roomId}/queue/suggestions", response_model=QueueSnapshot)
def suggest_room_track(
    body: QueueSuggestionCreate,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> QueueSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_queue_vote_eligibility(db, room, principal.account.id)
    fingerprint = request_fingerprint(
        "room.queue.suggest", body.model_dump(mode="json", by_alias=True)
    )
    previous = check_queue_operation(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        fingerprint=fingerprint,
    )
    if previous is not None:
        response = queue_snapshot(db, room, principal.account.id)
        db.commit()
        return response
    assert_expected_revision(room, body.expected_revision)
    song = db.get(Song, body.song_id)
    if song is None:
        raise APIError(404, "SONG_NOT_FOUND", "The requested song was not found.")
    duplicate = db.scalar(
        select(QueueEntry.id).where(
            QueueEntry.room_id == room.id,
            QueueEntry.song_id == song.id,
            QueueEntry.status.in_(("current", "upcoming")),
        )
    )
    if duplicate is not None:
        raise APIError(
            409,
            "DUPLICATE_SONG",
            "This song is already current or upcoming in the room.",
        )
    entry = QueueEntry(
        room_id=room.id,
        song_id=song.id,
        added_by_account_id=principal.account.id,
        insertion_order=room.queue_next_order,
        status="upcoming",
    )
    room.queue_next_order += 1
    db.add(entry)
    db.flush()
    record_queue_operation(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        fingerprint=fingerprint,
    )
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.queue.updated",
        payload={
            "activity": "song_suggested",
            "entryId": str(entry.id),
            "songId": str(song.id),
        },
    )
    response = queue_snapshot(db, room, principal.account.id)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.delete(
    "/{roomId}/queue/{entryId}",
    response_model=QueueSnapshot,
)
def remove_room_suggestion(
    body: QueueMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    entry_id: UUID = Path(alias="entryId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> QueueSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_queue_policy_eligibility(db, room, principal.account.id)
    data = {
        "expectedRevision": body.expected_revision,
        "operationId": str(body.operation_id),
        "entryId": str(entry_id),
    }
    fingerprint = request_fingerprint("room.queue.remove", data)
    previous = check_queue_operation(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        fingerprint=fingerprint,
    )
    if previous is not None:
        response = queue_snapshot(db, room, principal.account.id)
        db.commit()
        return response
    assert_expected_revision(room, body.expected_revision)
    entry = db.scalar(
        select(QueueEntry)
        .where(
            QueueEntry.id == entry_id,
            QueueEntry.room_id == room.id,
        )
        .with_for_update()
    )
    if entry is None:
        raise not_found()
    if entry.status == "current":
        raise APIError(
            409,
            "CURRENT_TRACK",
            "The current track cannot be removed through queue suggestions.",
        )
    if entry.status != "upcoming":
        raise APIError(
            409,
            "QUEUE_ENTRY_NOT_UPCOMING",
            "Only upcoming suggestions can be removed.",
        )
    if (
        entry.added_by_account_id != principal.account.id
        and room.host_account_id != principal.account.id
    ):
        raise APIError(
            403,
            "FORBIDDEN",
            "Only the suggester or room host may remove this suggestion.",
        )
    entry.status = "removed"
    record_queue_operation(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        fingerprint=fingerprint,
    )
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.queue.updated",
        payload={
            "activity": "song_suggestion_removed",
            "entryId": str(entry.id),
            "songId": str(entry.song_id),
        },
    )
    response = queue_snapshot(db, room, principal.account.id)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.put(
    "/{roomId}/queue/{entryId}/vote",
    response_model=QueueSnapshot,
)
def set_room_track_vote(
    body: QueueVoteSet,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    entry_id: UUID = Path(alias="entryId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> QueueSnapshot:
    room = require_active_room(db, room_id, principal.account.id)
    require_queue_vote_eligibility(db, room, principal.account.id)
    data = body.model_dump(mode="json", by_alias=True)
    data["entryId"] = str(entry_id)
    fingerprint = request_fingerprint("room.queue.vote", data)
    previous = check_queue_operation(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        fingerprint=fingerprint,
    )
    if previous is not None:
        response = queue_snapshot(db, room, principal.account.id)
        db.commit()
        return response
    assert_expected_revision(room, body.expected_revision)
    entry = db.scalar(
        select(QueueEntry)
        .where(
            QueueEntry.id == entry_id,
            QueueEntry.room_id == room.id,
        )
        .with_for_update()
    )
    if entry is None:
        raise not_found()
    if entry.status == "current":
        raise APIError(
            409,
            "CURRENT_TRACK",
            "The current track cannot be voted on.",
        )
    if entry.status != "upcoming":
        raise APIError(
            409,
            "VOTING_CLOSED",
            "Voting is closed for this queue entry.",
        )
    vote = db.scalar(
        select(QueueVote)
        .where(
            QueueVote.queue_entry_id == entry.id,
            QueueVote.account_id == principal.account.id,
        )
        .with_for_update()
    )
    if vote is None:
        db.add(
            QueueVote(
                queue_entry_id=entry.id,
                account_id=principal.account.id,
                value=body.value,
            )
        )
    else:
        vote.value = body.value
        vote.updated_at = utc_now()
    record_queue_operation(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        fingerprint=fingerprint,
    )
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.queue.updated",
        payload={"activity": "vote_changed"},
    )
    response = queue_snapshot(db, room, principal.account.id)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.patch("/{roomId}", response_model=RoomResponse)
def update_room(
    body: RoomUpdate,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomResponse:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id != principal.account.id:
        raise APIError(403, "FORBIDDEN", "Only the room host may manage this room.")
    assert_expected_revision(room, body.expected_revision)
    if body.vote_eligibility == "invitees" and room.vote_eligibility != "invitees":
        raise APIError(
            403,
            "LICENSE_REQUIRED",
            "An invitees-only voting license is required for this policy.",
        )
    values = body.model_dump(exclude_unset=True)
    for key in ("name", "description", "visibility", "vote_eligibility"):
        if key in values:
            setattr(room, key, values[key])
    if "genre" in values:
        room.genre = _validated_room_genre(values["genre"])
    if room.visibility == "private":
        accepted_ids = set(
            db.scalars(
                select(RoomInvitation.invitee_account_id).where(
                    RoomInvitation.room_id == room.id,
                    RoomInvitation.status == "accepted",
                )
            ).all()
        )
        for member in list(room.memberships):
            if member.role != "host" and member.account_id not in accepted_ids:
                room.memberships.remove(member)
                db.delete(member)
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.updated",
        payload={
            "activity": "room_changed",
            "changedFields": sorted(
                key
                for key in values
                if key in {"name", "description", "genre", "visibility", "vote_eligibility"}
            ),
        },
    )
    response = room_response(db, room, principal.account.id)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.post("/{roomId}/join", response_model=RoomResponse)
def join_room(
    body: RoomMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomResponse:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id == principal.account.id or any(
        item.account_id == principal.account.id for item in room.memberships
    ):
        raise APIError(409, "ALREADY_JOINED", "You are already a room participant.")
    if room.visibility == "private" and not is_accepted_invitee(
        db, room.id, principal.account.id
    ):
        raise not_found()
    assert_expected_revision(room, body.expected_revision)
    member = RoomMembership(
        room_id=room.id,
        account_id=principal.account.id,
        role="member",
    )
    room.memberships.append(member)
    db.add(member)
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.member.joined",
    )
    response = room_response(db, room, principal.account.id)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.post("/{roomId}/leave", response_model=RoomResponse)
def leave_room(
    body: RoomMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomResponse:
    room = require_active_room(db, room_id, principal.account.id)
    member = db.scalar(
        select(RoomMembership)
        .where(
            RoomMembership.room_id == room.id,
            RoomMembership.account_id == principal.account.id,
        )
        .with_for_update()
    )
    if member is None:
        raise APIError(409, "NOT_A_MEMBER", "You are not a room participant.")
    if member.role == "host":
        raise APIError(
            409,
            "HOST_CANNOT_LEAVE",
            "The host must end the room instead of leaving it.",
        )
    assert_expected_revision(room, body.expected_revision)
    room.memberships.remove(member)
    db.delete(member)
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.member.left",
    )
    response = room_response(db, room, principal.account.id)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.get("/{roomId}/participants", response_model=RoomDetailResponse)
def get_room_participants(
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomDetailResponse:
    room = require_room_read(db, room_id, principal.account.id)
    return room_response(db, room, principal.account.id, detail=True)


@router.post("/{roomId}/end", response_model=RoomResponse)
def end_room(
    body: RoomMutation,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomResponse:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id != principal.account.id:
        raise APIError(403, "FORBIDDEN", "Only the room host may end this room.")
    assert_expected_revision(room, body.expected_revision)
    room.playback_position_ms = _playback_position_now(db, room)
    room.playback_status = "ended"
    room.playback_updated_at = utc_now()
    room.playback_transition_id = None
    room.playback_error_code = None
    room.status = "ended"
    room.ended_at = utc_now()
    discovery_mapping = db.scalar(
        select(RoomDiscoveryMapping).where(
            RoomDiscoveryMapping.room_id == room.id
        )
    )
    if discovery_mapping is not None and discovery_mapping.revoked_at is None:
        discovery_mapping.revoked_at = room.ended_at
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.ended",
    )
    response = room_response(db, room, principal.account.id)
    _commit_and_emit(request, db, room.id, event, close_after_publish=True)
    return response


@router.post(
    "/{roomId}/invitations",
    response_model=RoomInvitationResponse,
    status_code=201,
)
def invite_to_room(
    body: RoomInvitationCreate,
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomInvitationResponse:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id != principal.account.id:
        raise APIError(403, "FORBIDDEN", "Only the room host may invite accounts.")
    assert_expected_revision(room, body.expected_revision)
    invitee = db.get(Account, body.invitee_account_id)
    if invitee is None or invitee.id == room.host_account_id:
        raise not_found()
    active = db.scalar(
        select(RoomInvitation).where(
            RoomInvitation.room_id == room.id,
            RoomInvitation.invitee_account_id == invitee.id,
            RoomInvitation.status.in_(("pending", "accepted")),
        )
    )
    if active is not None:
        raise APIError(
            409,
            "INVITATION_ALREADY_ACTIVE",
            "An active invitation already exists for this account.",
        )
    invitation = RoomInvitation(
        room_id=room.id,
        invitee_account_id=invitee.id,
        inviter_account_id=principal.account.id,
        status="pending",
    )
    db.add(invitation)
    db.flush()
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        operation_id=body.operation_id,
        event_type="room.invitation.updated",
        payload={
            "activity": "invitation_created",
            "invitationId": str(invitation.id),
            "inviteeAccountId": str(invitation.invitee_account_id),
            "invitationStatus": invitation.status,
        },
    )
    create_invitation_notification(
        db,
        invitee_account_id=invitee.id,
        inviter_account_id=principal.account.id,
        room_id=room.id,
        invitation_id=invitation.id,
        invitation_status=invitation.status,
        event_id=event.id,
    )
    result = invitation_response(invitation)
    _commit_and_emit(request, db, room.id, event)
    return result


@router.post(
    "/invitations/{invitationId}/respond",
    response_model=RoomInvitationResponse,
)
def respond_to_room_invitation(
    body: RoomInvitationRespond,
    request: Request,
    invitation_id: UUID = Path(alias="invitationId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomInvitationResponse:
    invitation = _load_owned_invitation(db, invitation_id, principal.account.id)
    room = get_room(db, invitation.room_id, lock=True)
    if room is None:
        raise not_found()
    invitation = db.scalar(
        select(RoomInvitation)
        .where(RoomInvitation.id == invitation_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if invitation is None:
        raise not_found()

    def add_membership_event_if_missing() -> RoomEvent | None:
        existing_member_id = db.scalar(
            select(RoomMembership.id).where(
                RoomMembership.room_id == room.id,
                RoomMembership.account_id == principal.account.id,
            )
        )
        if existing_member_id is not None:
            return None
        member = RoomMembership(
            room_id=room.id,
            account_id=principal.account.id,
            role="member",
        )
        room.memberships.append(member)
        db.add(member)
        db.flush()
        return add_event(
            db,
            room,
            actor_id=principal.account.id,
            event_type="room.member.joined",
        )

    if invitation.status != "pending":
        if room.status == "active" and invitation.status == body.response:
            membership_event = (
                add_membership_event_if_missing()
                if body.response == "accepted"
                else None
            )
            response = invitation_response(invitation)
            _commit_and_emit(
                request,
                db,
                room.id,
                membership_event,
            )
            return response
        raise APIError(
            409,
            "INVITATION_NOT_PENDING",
            "This room invitation is no longer pending.",
        )
    if room.status != "active":
        raise APIError(409, "ROOM_ENDED", "This room has ended.")
    invitation.status = body.response
    invitation.updated_at = utc_now()
    invitation_event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        event_type="room.invitation.updated",
        payload={
            "activity": f"invitation_{invitation.status}",
            "invitationId": str(invitation.id),
            "inviteeAccountId": str(invitation.invitee_account_id),
            "invitationStatus": invitation.status,
        },
    )
    create_notification(
        db,
        recipient_account_id=room.host_account_id,
        producer_event_id=invitation_event.id,
        kind="room_activity",
        actor_account_id=principal.account.id,
        destination=DestinationReference(type="room", id=room.id),
        details={
            "invitationId": str(invitation.id),
            "invitationStatus": invitation.status,
        },
    )
    events = [invitation_event]
    if body.response == "accepted":
        membership_event = add_membership_event_if_missing()
        if membership_event is not None:
            events.append(membership_event)
    response = invitation_response(invitation)
    _commit_and_emit(request, db, room.id, events)
    return response


@router.delete(
    "/{roomId}/invitations/{invitationId}",
    response_model=RoomInvitationResponse,
)
def revoke_room_invitation(
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    invitation_id: UUID = Path(alias="invitationId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomInvitationResponse:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id != principal.account.id:
        raise APIError(403, "FORBIDDEN", "Only the room host may revoke invitations.")
    invitation = db.scalar(
        select(RoomInvitation)
        .where(
            RoomInvitation.id == invitation_id,
            RoomInvitation.room_id == room.id,
        )
        .with_for_update()
    )
    if invitation is None or invitation.status not in {"pending", "accepted"}:
        raise not_found()
    invitation.status = "revoked"
    invitation.updated_at = utc_now()
    member = db.scalar(
        select(RoomMembership).where(
            RoomMembership.room_id == room.id,
            RoomMembership.account_id == invitation.invitee_account_id,
        )
    )
    if member is not None:
        room.memberships.remove(member)
        db.delete(member)
    invitation_event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        event_type="room.invitation.updated",
        payload={
            "activity": "invitation_revoked",
            "invitationId": str(invitation.id),
            "inviteeAccountId": str(invitation.invitee_account_id),
            "invitationStatus": invitation.status,
        },
    )
    create_notification(
        db,
        recipient_account_id=invitation.invitee_account_id,
        producer_event_id=invitation_event.id,
        kind="room_invitation",
        actor_account_id=principal.account.id,
        destination=DestinationReference(type="room", id=room.id),
        details={
            "invitationId": str(invitation.id),
            "invitationStatus": invitation.status,
        },
    )
    response = invitation_response(invitation)
    events = [invitation_event]
    if member is not None:
        events.append(
            add_event(
                db,
                room,
                actor_id=principal.account.id,
                event_type="room.member.left",
            )
        )
    _commit_and_emit(request, db, room.id, events)
    return response


@router.post(
    "/{roomId}/join-code",
    response_model=RoomJoinCodeResponse,
)
def rotate_room_join_code(
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> RoomJoinCodeResponse:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id != principal.account.id:
        raise APIError(403, "FORBIDDEN", "Only the room host may manage its join code.")
    code, expires_at = issue_join_code(db, room, request.app.state.settings)
    event = add_event(
        db,
        room,
        actor_id=principal.account.id,
        event_type="room.join_code.rotated",
    )
    response = RoomJoinCodeResponse(room_id=room.id, code=code, expires_at=expires_at)
    _commit_and_emit(request, db, room.id, event)
    return response


@router.delete("/{roomId}/join-code", status_code=204)
def revoke_room_join_code(
    request: Request,
    room_id: UUID = Path(alias="roomId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> Response:
    room = require_active_room(db, room_id, principal.account.id)
    if room.host_account_id != principal.account.id:
        raise APIError(403, "FORBIDDEN", "Only the room host may manage its join code.")
    code = db.scalar(
        select(RoomJoinCode)
        .where(RoomJoinCode.room_id == room.id)
        .with_for_update()
    )
    if code is not None and code.revoked_at is None:
        code.revoked_at = utc_now()
        event = add_event(
            db,
            room,
            actor_id=principal.account.id,
            event_type="room.join_code.revoked",
        )
        _commit_and_emit(request, db, room.id, event)
    else:
        db.commit()
    return Response(status_code=204)


def _websocket_credentials(
    websocket: WebSocket,
    db: Session,
    access_token: str | None = None,
) -> tuple[UUID, UUID, str] | None:
    if access_token is None:
        authorization = websocket.headers.get("authorization", "")
        scheme, _, access_token = authorization.partition(" ")
        if scheme.lower() != "bearer":
            return None
    if not access_token or len(access_token) > 128:
        return None
    digest = keyed_digest(
        websocket.app.state.settings, "access-token", access_token.strip()
    )
    result = db.execute(
        select(AuthSession, Account)
        .join(Account, Account.id == AuthSession.account_id)
        .where(AuthSession.access_token_digest == digest)
    ).first()
    if result is None:
        return None
    auth_session, account = result
    now = utc_now()
    if (
        auth_session.revoked_at is not None
        or auth_session.access_expires_at <= now
        or auth_session.absolute_expires_at <= now
    ):
        return None
    return account.id, auth_session.id, digest


@router.websocket("/{roomId}/events")
async def room_events(
    websocket: WebSocket,
    room_id: UUID = Path(alias="roomId"),
    after_revision: str | None = Query(default=None, alias="afterRevision"),
) -> None:
    if not websocket_origin_allowed(
        websocket.headers.get("origin"),
        parse_origin_allowlist(websocket.app.state.settings.websocket_allowed_origins),
    ):
        await websocket.close(code=4403)
        return
    if after_revision is not None and not _REVISION_PATTERN.fullmatch(after_revision):
        await websocket.close(code=4400)
        return
    browser_auth = (
        "authorization" not in websocket.headers
        and websocket.headers.get("origin") is not None
    )
    if not browser_auth and "authorization" not in websocket.headers:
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
        credentials = _websocket_credentials(websocket, db, access_token)
        if credentials is None:
            await websocket.close(code=4401)
            return
        account_id, session_id, access_token_digest = credentials
        room = get_room(db, room_id)
        if room is None or not can_read(db, room, account_id):
            await websocket.close(code=4404)
            return
        current_revision = room.revision

    hub: RoomEventHub = websocket.app.state.room_event_hub
    subscription = hub.subscribe(
        room_id,
        account_id,
        session_id,
        access_token_digest,
        int(after_revision) if after_revision is not None else 0,
    )
    if not browser_auth:
        await websocket.accept()
    log_websocket_connection(
        websocket,
        str(account_id),
        "WS /api/v1/rooms/{roomId}/events",
    )
    try:
        with SessionLocal() as db:
            room = get_room(db, room_id)
            if room is None or not can_read(db, room, account_id):
                await websocket.close(code=4404)
                return
            current_revision = room.revision
        hub.set_revision(subscription, current_revision)
        if after_revision is None or int(after_revision) != current_revision:
            await websocket.send_json(
                {
                    "eventId": str(uuid4()),
                    "type": "room.resync_required",
                    "resourceType": "room",
                    "resourceId": str(room_id),
                    "revision": str(current_revision),
                    "occurredAt": datetime.now(UTC).isoformat(),
                    "operationId": None,
                    "payload": {"reason": "revision_gap"},
                }
            )
        next_heartbeat = asyncio.get_running_loop().time() + 25
        receive_task = asyncio.create_task(websocket.receive())
        while True:
            queue_task = asyncio.create_task(
                asyncio.to_thread(subscription.events.get, True, 1)
            )
            done, _pending = await asyncio.wait(
                {receive_task, queue_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            if receive_task in done:
                incoming = receive_task.result()
                if incoming["type"] == "websocket.disconnect":
                    queue_task.cancel()
                    return
                receive_task = asyncio.create_task(websocket.receive())
            if queue_task in done:
                try:
                    message = queue_task.result()
                except Empty:
                    message = None
                if message is closed_signal():
                    await websocket.close(code=4404)
                    return
                if message is not None:
                    try:
                        await asyncio.wait_for(websocket.send_json(message), 10)
                    except TimeoutError:
                        await websocket.close(code=1013)
                        return
            else:
                queue_task.cancel()
            if asyncio.get_running_loop().time() >= next_heartbeat:
                with SessionLocal() as db:
                    auth_session = db.get(AuthSession, session_id)
                    room = get_room(db, room_id)
                    if (
                        auth_session is None
                        or auth_session.revoked_at is not None
                        or auth_session.access_expires_at <= utc_now()
                        or auth_session.absolute_expires_at <= utc_now()
                        or auth_session.access_token_digest != access_token_digest
                    ):
                        await websocket.close(code=4401)
                        return
                    if room is None or not can_read(db, room, account_id):
                        await websocket.close(code=4404)
                        return
                try:
                    await asyncio.wait_for(websocket.send_json({"type": "heartbeat"}), 10)
                except TimeoutError:
                    await websocket.close(code=1013)
                    return
                next_heartbeat = asyncio.get_running_loop().time() + 25
    except WebSocketDisconnect:
        return
    finally:
        hub.unsubscribe(subscription)
