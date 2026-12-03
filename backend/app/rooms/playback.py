from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.errors import APIError
from app.auth.security import utc_now
from app.rooms.models import PlaybackOperation, QueueEntry, QueueVote, Room
from app.rooms.schemas import PlaybackSnapshot
from app.catalog.models import Song


def current_entry(db: Session, room: Room) -> QueueEntry | None:
    return db.scalar(
        select(QueueEntry).where(
            QueueEntry.room_id == room.id,
            QueueEntry.status == "current",
        )
    )


def next_entry(db: Session, room: Room) -> QueueEntry | None:
    score = (
        select(func.coalesce(func.sum(QueueVote.value), 0))
        .where(QueueVote.queue_entry_id == QueueEntry.id)
        .scalar_subquery()
    )
    return db.scalar(
        select(QueueEntry)
        .where(
            QueueEntry.room_id == room.id,
            QueueEntry.status == "upcoming",
        )
        .order_by(score.desc(), QueueEntry.insertion_order)
        .limit(1)
    )


def snapshot(db: Session, room: Room, *, now: datetime | None = None) -> PlaybackSnapshot:
    moment = now or utc_now()
    row = db.execute(
        select(QueueEntry.id, Song.duration_ms)
        .join(Song, Song.id == QueueEntry.song_id)
        .where(
            QueueEntry.room_id == room.id,
            QueueEntry.status == "current",
        )
    ).first()
    entry_id = row.id if row is not None else None
    position_ms = room.playback_position_ms
    if room.playback_status == "playing":
        elapsed_ms = max(
            0, int((moment - room.playback_updated_at).total_seconds() * 1000)
        )
        position_ms += elapsed_ms
    if row is not None:
        position_ms = min(position_ms, row.duration_ms)
    elif room.playback_status in {"idle", "ended"}:
        position_ms = 0
    return PlaybackSnapshot(
        room_id=room.id,
        current_entry_id=entry_id,
        status=room.playback_status,
        position_ms=position_ms,
        server_time=moment,
        revision=str(room.revision),
        transition_id=room.playback_transition_id,
        failure_code=room.playback_error_code,
    )


def require_host(room: Room, account_id: UUID) -> None:
    if room.host_account_id != account_id:
        raise APIError(403, "FORBIDDEN", "Only the current room host may control playback.")


def check_operation(
    db: Session,
    room: Room,
    *,
    actor_id: UUID,
    operation_id: UUID,
    fingerprint: str,
) -> PlaybackOperation | None:
    previous = db.scalar(
        select(PlaybackOperation).where(
            PlaybackOperation.room_id == room.id,
            PlaybackOperation.operation_id == operation_id,
        )
    )
    if previous is None:
        return None
    if (
        previous.actor_account_id != actor_id
        or previous.request_fingerprint != fingerprint
    ):
        raise APIError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "The operation ID was already used for a different request.",
        )
    return previous


def record_operation(
    db: Session,
    room: Room,
    *,
    actor_id: UUID,
    operation_id: UUID,
    fingerprint: str,
) -> None:
    db.add(
        PlaybackOperation(
            room_id=room.id,
            operation_id=operation_id,
            actor_account_id=actor_id,
            request_fingerprint=fingerprint,
            result_revision=room.revision + 1,
        )
    )


def advance(db: Session, room: Room, *, previous_status: str = "played") -> QueueEntry | None:
    current = current_entry(db, room)
    if current is not None:
        current.status = previous_status
        db.flush()
    following = next_entry(db, room)
    if following is not None:
        following.status = "current"
    room.playback_status = "starting" if following is not None else "idle"
    room.playback_position_ms = 0
    room.playback_updated_at = utc_now()
    room.playback_transition_id = uuid4() if following is not None else None
    room.playback_error_code = None
    return following
