from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.auth.schemas import to_camel


ClientActionName = Literal[
    "app.launch",
    "auth.register",
    "auth.login",
    "auth.verify_email",
    "auth.resend_verification",
    "auth.request_password_reset",
    "auth.confirm_password_reset",
    "auth.change_password",
    "auth.google_sign_in",
    "auth.link_google",
    "auth.unlink_google",
    "auth.refresh",
    "auth.logout",
    "onboarding.complete",
    "search.songs",
    "profile.view",
    "profile.update",
    "profile.update_preferences",
    "profile.avatar_upload",
    "profile.avatar_delete",
    "friendship.request",
    "friendship.respond",
    "friendship.remove",
    "notifications.view",
    "notifications.mark_read",
    "notifications.mark_all_read",
    "playlist.create",
    "playlist.search",
    "playlist.view",
    "playlist.update",
    "playlist.delete",
    "playlist.invite",
    "playlist.respond_invitation",
    "playlist.revoke_invitation",
    "playlist.add_entries",
    "playlist.remove_entry",
    "playlist.reorder_entries",
    "room.create",
    "room.search",
    "room.view",
    "room.join",
    "room.leave",
    "room.invite",
    "room.respond_invitation",
    "room.revoke_invitation",
    "room.redeem_join_code",
    "room.rotate_join_code",
    "room.end",
    "queue.view",
    "queue.suggest",
    "queue.remove_suggestion",
    "queue.set_vote",
    "playback.view",
    "playback.start",
    "playback.pause",
    "playback.resume",
    "playback.seek",
    "playback.skip",
    "playback.complete",
    "playback.acknowledge_failure",
    "settings.view",
    "settings.update",
    "help.view",
    "realtime.playlist_connect",
    "realtime.playlist_reconnect",
    "realtime.room_connect",
    "realtime.room_reconnect",
]


class ClientActionRequest(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
    )

    action_name: ClientActionName
    platform: Literal["ios", "android"]
    device_model: str = Field(
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,63}$",
    )
    app_version: str = Field(
        min_length=1,
        max_length=48,
        pattern=r"^[A-Za-z0-9][A-Za-z0-9 .()+_-]{0,47}$",
    )


class ClientActionResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    event_id: UUID
    received_at: datetime
