from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import ConfigDict, Field, SecretStr, field_validator

from app.auth.schemas import AuthModel, to_camel


class SubscriptionOffer(AuthModel):
    plan_id: str
    name: str
    description: str
    billing_mode: Literal["demonstration"] = "demonstration"
    payment_required: Literal[False] = False
    payment_method_required: bool = False
    first_month_free: bool = False
    post_demo_price_display: str | None = None
    auto_renew: Literal[False] = False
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


class DemoPaymentMethodCreate(AuthModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
    )

    card_number: SecretStr = Field(min_length=13, max_length=19)

    @field_validator("card_number")
    @classmethod
    def validate_demo_number(cls, value: SecretStr) -> SecretStr:
        number = value.get_secret_value()
        if (
            not number.isascii()
            or not number.isdigit()
            or not 13 <= len(number) <= 19
        ):
            raise ValueError("Enter a demo card number containing 13 to 19 digits.")
        return value


class DemoPaymentMethodResponse(AuthModel):
    id: UUID
    brand: Literal["demo"] = "demo"
    last_four: str
    is_default: bool
    created_at: datetime


class DemoPaymentMethodListResponse(AuthModel):
    items: list[DemoPaymentMethodResponse]
    default_payment_method_id: UUID | None
