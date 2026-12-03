from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.auth.schemas import AuthModel


class SubscriptionOffer(AuthModel):
    plan_id: str
    name: str
    description: str
    billing_mode: Literal["demonstration"] = "demonstration"
    payment_required: Literal[False] = False
    capabilities: dict[str, bool]
    limits: dict[str, int]
    demo_duration_days: int | None


class SubscriptionOffersResponse(AuthModel):
    mode: Literal["demonstration"] = "demonstration"
    payment_processing: Literal[False] = False
    offers: list[SubscriptionOffer]


class SubscriptionUsage(AuthModel):
    owned_playlists: int = Field(ge=0)


class CurrentSubscriptionResponse(AuthModel):
    mode: Literal["demonstration"] = "demonstration"
    paid_activation: Literal[False] = False
    current_offer: SubscriptionOffer
    effective_at: datetime
    expires_at: datetime | None
    usage: SubscriptionUsage
    entitlements: dict[str, bool]


class PlanChangeRequest(AuthModel):
    operation_id: UUID
    plan_id: str = Field(min_length=1, max_length=32)


class PlanChangeResponse(AuthModel):
    mode: Literal["demonstration"] = "demonstration"
    paid_activation: Literal[False] = False
    offer: SubscriptionOffer
    effective_at: datetime
    expires_at: datetime | None
    changed: bool
