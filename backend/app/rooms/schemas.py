from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field, field_validator, model_validator

from app.auth.schemas import AuthModel


Visibility = Literal["public", "private"]
VoteEligibility = Literal["everyone", "invitees"]


class RoomCreate(AuthModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=1000)
    genre: str | None = Field(default=None, max_length=80)
    visibility: Visibility = "public"
    vote_eligibility: VoteEligibility = "everyone"
    operation_id: UUID

    @field_validator("name", "description", "genre")
    @classmethod
    def trim_text(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if info.field_name == "name" and not normalized:
            raise ValueError("Name must not be blank.")
        if info.field_name == "genre" and not normalized:
            return None
        return normalized


class RoomUpdate(AuthModel):
    expected_revision: str = Field(pattern=r"^[1-9][0-9]{0,17}$")
    operation_id: UUID
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    genre: str | None = Field(default=None, max_length=80)
    visibility: Visibility | None = None
    vote_eligibility: VoteEligibility | None = None

    @field_validator("name", "description", "genre")
    @classmethod
    def trim_optional_text(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if info.field_name == "name" and not normalized:
            raise ValueError("Name must not be blank.")
        if info.field_name == "genre" and not normalized:
            return None
        return normalized


class RoomMutation(AuthModel):
    expected_revision: str = Field(pattern=r"^[1-9][0-9]{0,17}$")
    operation_id: UUID


class RoomInvitationCreate(RoomMutation):
    invitee_account_id: UUID


class RoomInvitationRespond(AuthModel):
    response: Literal["accepted", "declined"]


class RoomInvitationResponse(AuthModel):
    id: UUID
    room_id: UUID
    invitee_account_id: UUID
    inviter_account_id: UUID
    status: Literal["pending", "accepted", "declined", "revoked"]
    created_at: datetime
    updated_at: datetime


class RoomInvitationListResponse(AuthModel):
    items: list[RoomInvitationResponse]


class RoomJoinCodeResponse(AuthModel):
    room_id: UUID
    code: str
    expires_at: datetime


class RoomJoinCodeRedeem(AuthModel):
    code: str = Field(pattern=r"^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$")


class RoomPermissions(AuthModel):
    can_read: bool
    can_join: bool
    can_leave: bool
    can_vote: bool
    can_manage: bool
    can_invite: bool


class RoomParticipant(AuthModel):
    account_id: UUID
    role: Literal["host", "member"]
    joined_at: datetime


class RoomResponse(AuthModel):
    id: UUID
    name: str
    description: str
    genre: str | None
    host_account_id: UUID
    visibility: Visibility
    vote_eligibility: VoteEligibility
    status: Literal["active", "ended"]
    revision: str
    participants_count: int
    viewer_role: Literal["host", "member", "visitor"]
    permissions: RoomPermissions
    created_at: datetime
    updated_at: datetime
    ended_at: datetime | None


class RoomDiscoveryMappingResponse(AuthModel):
    identifier: UUID
    room_id: UUID


class RoomDiscoveryResponse(AuthModel):
    room_id: UUID
    name: str
    description: str
    genre: str | None
    visibility: Visibility
    status: Literal["active"]


class RoomDetailResponse(RoomResponse):
    participants: list[RoomParticipant]


class RoomListResponse(AuthModel):
    items: list[RoomResponse]
    next_cursor: str | None


class RoomEventResponse(AuthModel):
    event_id: UUID
    type: str
    resource_type: Literal["room"] = "room"
    resource_id: UUID
    revision: str
    occurred_at: datetime
    operation_id: UUID | None
    actor_account_id: UUID | None
    payload: dict[str, object]


class RoomActivityResponse(AuthModel):
    items: list[RoomEventResponse]
    next_cursor: str | None


class RoomGenreListResponse(AuthModel):
    items: list[str]


class RoomCodeResponse(AuthModel):
    joined: bool
    room: RoomResponse


QueueVoteValue = Literal[-1, 0, 1]


class QueueMutation(AuthModel):
    expected_revision: str = Field(pattern=r"^[1-9][0-9]{0,17}$")
    operation_id: UUID


class QueueSuggestionCreate(QueueMutation):
    song_id: UUID


class QueueVoteSet(QueueMutation):
    value: QueueVoteValue


class QueueEntryResponse(AuthModel):
    id: UUID
    song_id: UUID
    title: str
    artist: str
    album: str | None
    duration_ms: int
    added_by_account_id: UUID | None
    insertion_order: int
    score: int
    my_vote: QueueVoteValue
    added_at: datetime


class QueueSnapshot(AuthModel):
    room_id: UUID
    revision: str
    current_entry: QueueEntryResponse | None
    items: list[QueueEntryResponse]


PlaybackStatus = Literal["idle", "starting", "playing", "paused", "error", "ended"]


class PlaybackMutation(AuthModel):
    expected_revision: str = Field(pattern=r"^[1-9][0-9]{0,17}$")
    operation_id: UUID


class PlaybackSeek(PlaybackMutation):
    position_ms: int = Field(ge=0, le=2_147_483_647)


class PlaybackCompletion(PlaybackMutation):
    entry_id: UUID
    transition_id: UUID


class PlaybackAcknowledgement(PlaybackMutation):
    transition_id: UUID
    result: Literal["started", "failed"]
    failure_code: str | None = Field(
        default=None, pattern=r"^[A-Za-z0-9._-]{1,80}$"
    )

    @model_validator(mode="after")
    def validate_failure_code(self) -> "PlaybackAcknowledgement":
        if self.result == "failed" and self.failure_code is None:
            raise ValueError("A failure code is required when playback fails.")
        if self.result == "started" and self.failure_code is not None:
            raise ValueError("A failure code is only valid for a failed start.")
        return self


class PlaybackSnapshot(AuthModel):
    room_id: UUID
    current_entry_id: UUID | None
    status: PlaybackStatus
    position_ms: int
    server_time: datetime
    revision: str
    transition_id: UUID | None
    failure_code: str | None
