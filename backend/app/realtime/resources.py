import asyncio
import json
import logging
from typing import Any
from uuid import UUID

import psycopg
from sqlalchemy import select

from app.auth.models import AuthSession
from app.auth.security import utc_now
from app.db.session import SessionLocal
from app.playlists.models import Playlist, PlaylistDeletion, PlaylistEvent
from app.playlists.service import can_read as can_read_playlist
from app.playlists.realtime import PlaylistEventHub, PlaylistSubscription
from app.rooms.models import Room, RoomEvent
from app.rooms.realtime import RoomEventHub, RoomSubscription
from app.rooms.service import can_read as can_read_room


logger = logging.getLogger("cuevo.realtime")


def _session_is_active(session_id: UUID, digest: str) -> bool:
    with SessionLocal() as db:
        session = db.get(AuthSession, session_id)
        now = utc_now()
        return bool(
            session is not None
            and session.revoked_at is None
            and session.access_expires_at > now
            and session.absolute_expires_at > now
            and session.access_token_digest == digest
        )


def _playlist_authorized(item: PlaylistSubscription) -> bool:
    if not _session_is_active(item.session_id, item.access_token_digest):
        return False
    with SessionLocal() as db:
        playlist = db.get(Playlist, item.playlist_id)
        return playlist is not None and can_read_playlist(db, playlist, item.account_id)


def _room_authorized(item: RoomSubscription) -> bool:
    if not _session_is_active(item.session_id, item.access_token_digest):
        return False
    with SessionLocal() as db:
        room = db.get(Room, item.room_id)
        return room is not None and (
            can_read_room(db, room, item.account_id)
            or (room.status == "ended" and room.visibility == "public")
        )


def _replay_events(playlist_hub: PlaylistEventHub, room_hub: RoomEventHub) -> None:
    playlists = playlist_hub.subscriptions()
    rooms = room_hub.subscriptions()
    with SessionLocal() as db:
        for resource_id in {item.playlist_id for item in playlists}:
            subscriptions = [item for item in playlists if item.playlist_id == resource_id]
            after_revision = min(item.last_revision for item in subscriptions)
            events = db.scalars(
                select(PlaylistEvent)
                .where(PlaylistEvent.playlist_id == resource_id,
                       PlaylistEvent.revision > after_revision)
                .order_by(PlaylistEvent.revision)
            ).all()
            for record in events:
                playlist_hub.publish(resource_id, {
                    "eventId": str(record.id), "type": record.event_type,
                    "resourceType": "playlist", "resourceId": str(resource_id),
                    "revision": str(record.revision),
                    "occurredAt": record.occurred_at.isoformat(),
                    "operationId": str(record.operation_id), "payload": record.payload,
                }, _playlist_authorized)
            deletion = db.scalar(
                select(PlaylistDeletion)
                .where(PlaylistDeletion.playlist_id == resource_id,
                       PlaylistDeletion.result_revision > after_revision)
                .order_by(PlaylistDeletion.result_revision.desc()).limit(1)
            )
            if deletion is not None:
                authorized = {UUID(value) for value in deletion.authorized_account_ids}
                playlist_hub.publish_deletion(resource_id, {
                    "eventId": str(deletion.id), "type": "playlist.deleted",
                    "resourceType": "playlist", "resourceId": str(resource_id),
                    "revision": str(deletion.result_revision),
                    "occurredAt": deletion.deleted_at.isoformat(),
                    "operationId": str(deletion.operation_id), "payload": {},
                }, lambda item: item.account_id in authorized
                    and _session_is_active(item.session_id, item.access_token_digest))
        for resource_id in {item.room_id for item in rooms}:
            subscriptions = [item for item in rooms if item.room_id == resource_id]
            after_revision = min(item.last_revision for item in subscriptions)
            events = db.scalars(
                select(RoomEvent)
                .where(RoomEvent.room_id == resource_id, RoomEvent.revision > after_revision)
                .order_by(RoomEvent.revision)
            ).all()
            for record in events:
                event_type = record.event_type
                payload = {
                    "room.created": {}, "room.queue.updated": {"change": "queue"},
                    "room.playback.updated": {"change": "playback"},
                    "room.updated": {"change": "room"},
                    "room.invitation.updated": {"change": "invitation"},
                }.get(event_type, record.payload)
                room_hub.publish(resource_id, {
                    "eventId": str(record.id), "type": event_type,
                    "resourceType": "room", "resourceId": str(resource_id),
                    "revision": str(record.revision),
                    "occurredAt": record.occurred_at.isoformat(),
                    "operationId": str(record.operation_id) if record.operation_id else None,
                    "payload": payload,
                }, _room_authorized)


async def listen_resource_events(
    conninfo: str,
    playlist_hub: PlaylistEventHub,
    room_hub: RoomEventHub,
) -> None:
    """Fan committed resource events out to sockets on this API worker."""
    async with await psycopg.AsyncConnection.connect(conninfo, autocommit=True) as conn:
        await conn.execute("LISTEN cuevo_resource_events")
        _replay_events(playlist_hub, room_hub)
        async for notification in conn.notifies():
            try:
                data: dict[str, Any] = json.loads(notification.payload)
                resource_id = UUID(data["resourceId"])
                resource_type = data["resourceType"]
                event_type = data["eventType"]
                if resource_type == "playlist":
                    with SessionLocal() as db:
                        if event_type == "playlist.deleted":
                            record = db.get(PlaylistDeletion, UUID(data["eventId"]))
                            if record is None:
                                continue
                            authorized = {UUID(value) for value in record.authorized_account_ids}
                            event = {
                                "eventId": str(record.id),
                                "type": "playlist.deleted",
                                "resourceType": "playlist",
                                "resourceId": str(resource_id),
                                "revision": str(record.result_revision),
                                "occurredAt": record.deleted_at.isoformat(),
                                "operationId": str(record.operation_id),
                                "payload": {},
                            }
                        else:
                            record = db.get(PlaylistEvent, UUID(data["eventId"]))
                            if record is None:
                                continue
                            event = {
                                "eventId": str(record.id),
                                "type": record.event_type,
                                "resourceType": "playlist",
                                "resourceId": str(record.playlist_id),
                                "revision": str(record.revision),
                                "occurredAt": record.occurred_at.isoformat(),
                                "operationId": str(record.operation_id),
                                "payload": record.payload,
                            }
                    if event_type == "playlist.deleted":
                        playlist_hub.publish_deletion(
                            resource_id,
                            event,
                            lambda item: item.account_id in authorized
                            and _session_is_active(item.session_id, item.access_token_digest),
                        )
                    else:
                        playlist_hub.publish(resource_id, event, _playlist_authorized)
                elif resource_type == "room":
                    with SessionLocal() as db:
                        record = db.get(RoomEvent, UUID(data["eventId"]))
                        if record is None:
                            continue
                        room_type = record.event_type
                    legacy_payload = {
                        "room.created": {},
                        "room.queue.updated": {"change": "queue"},
                        "room.playback.updated": {"change": "playback"},
                        "room.updated": {"change": "room"},
                        "room.invitation.updated": {"change": "invitation"},
                    }.get(room_type, record.payload)
                    event = {
                        "eventId": str(record.id),
                        "type": room_type,
                        "resourceType": "room",
                        "resourceId": str(record.room_id),
                        "revision": str(record.revision),
                        "occurredAt": record.occurred_at.isoformat(),
                        "operationId": str(record.operation_id) if record.operation_id else None,
                        "payload": legacy_payload,
                    }
                    room_hub.publish(resource_id, event, _room_authorized)
            except (KeyError, TypeError, ValueError, json.JSONDecodeError):
                # Malformed notifications are ignored; resource logs remain authoritative.
                continue


async def run_resource_listener(
    database_url: str,
    playlist_hub: PlaylistEventHub,
    room_hub: RoomEventHub,
) -> None:
    conninfo = postgres_conninfo(database_url)
    while True:
        try:
            await listen_resource_events(conninfo, playlist_hub, room_hub)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("resource event listener reconnecting after %s", type(exc).__name__)
            await asyncio.sleep(2)


def postgres_conninfo(database_url: str) -> str:
    return database_url.replace("postgresql+psycopg://", "postgresql://", 1)


