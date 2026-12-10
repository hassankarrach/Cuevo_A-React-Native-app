import hashlib
import json
from datetime import datetime, timedelta
from uuid import UUID

from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.errors import APIError
from app.auth.models import Account
from app.auth.security import utc_now
from app.playlists.models import Playlist
from app.subscriptions.models import (
    DemoPaymentMethod,
    PlanChangeOperation,
    SubscriptionPlan,
)
from app.subscriptions.schemas import (
    CurrentSubscriptionResponse,
    DemoPaymentMethodListResponse,
    DemoPaymentMethodResponse,
    PlanChangeRequest,
    PlanChangeResponse,
    SubscriptionOffer,
    SubscriptionOffersResponse,
    SubscriptionUsage,
)


DEFAULT_PLAN_ID = "free"
INVITED_EDIT_CAPABILITY = "playlist_invited_edit"


def plan_request_fingerprint(plan_id: str) -> str:
    encoded = json.dumps(
        {"planId": plan_id, "kind": "subscription.change"},
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def get_offer(db: Session, plan_id: str) -> SubscriptionPlan | None:
    return db.scalar(
        select(SubscriptionPlan).where(
            SubscriptionPlan.id == plan_id,
            SubscriptionPlan.available.is_(True),
        )
    )


def require_offer(db: Session, plan_id: str) -> SubscriptionPlan:
    offer = get_offer(db, plan_id)
    if offer is None:
        raise APIError(
            404,
            "OFFER_NOT_FOUND",
            "The requested subscription offer is not available.",
        )
    return offer


def offer_response(offer: SubscriptionPlan) -> SubscriptionOffer:
    return SubscriptionOffer(
        plan_id=offer.id,
        name=offer.name,
        description=offer.description,
        billing_mode="demonstration",
        payment_required=False,
        capabilities=offer.capabilities,
        limits=offer.limits,
        demo_duration_days=offer.demo_duration_days,
        payment_method_required=offer.id == "plus",
        first_month_free=offer.id == "plus",
        post_demo_price_display="99 DH/month" if offer.id == "plus" else None,
        auto_renew=False,
    )


def _payment_method_response(
    method: DemoPaymentMethod,
) -> DemoPaymentMethodResponse:
    return DemoPaymentMethodResponse(
        id=method.id,
        brand="demo",
        last_four=method.last_four,
        is_default=method.is_default,
        created_at=method.created_at,
    )


def add_demo_payment_method(
    db: Session,
    account_id: UUID,
    card_number: SecretStr,
) -> DemoPaymentMethodResponse:
    account = db.scalar(
        select(Account).where(Account.id == account_id).with_for_update()
    )
    if account is None:
        raise APIError(404, "NOT_FOUND", "The requested account was not found.")
    is_first = db.scalar(
        select(DemoPaymentMethod.id)
        .where(DemoPaymentMethod.account_id == account_id)
        .limit(1)
    ) is None
    number = card_number.get_secret_value()
    method = DemoPaymentMethod(
        account_id=account_id,
        last_four=number[-4:],
        is_default=is_first,
    )
    db.add(method)
    db.flush()
    return _payment_method_response(method)


def list_demo_payment_methods(
    db: Session,
    account_id: UUID,
) -> DemoPaymentMethodListResponse:
    methods = list(
        db.scalars(
            select(DemoPaymentMethod)
            .where(DemoPaymentMethod.account_id == account_id)
            .order_by(
                DemoPaymentMethod.created_at.desc(), DemoPaymentMethod.id.desc()
            )
        ).all()
    )
    selected = next((method for method in methods if method.is_default), None)
    return DemoPaymentMethodListResponse(
        items=[_payment_method_response(method) for method in methods],
        default_payment_method_id=selected.id if selected is not None else None,
    )


def make_demo_payment_method_default(
    db: Session,
    account_id: UUID,
    payment_method_id: UUID,
) -> DemoPaymentMethodResponse:
    db.scalar(select(Account).where(Account.id == account_id).with_for_update())
    method = db.scalar(
        select(DemoPaymentMethod).where(
            DemoPaymentMethod.id == payment_method_id,
            DemoPaymentMethod.account_id == account_id,
        )
    )
    if method is None:
        raise APIError(404, "NOT_FOUND", "The requested payment method was not found.")
    db.query(DemoPaymentMethod).filter(
        DemoPaymentMethod.account_id == account_id,
        DemoPaymentMethod.is_default.is_(True),
    ).update({DemoPaymentMethod.is_default: False}, synchronize_session="fetch")
    method.is_default = True
    db.flush()
    return _payment_method_response(method)


def delete_demo_payment_method(
    db: Session,
    account_id: UUID,
    payment_method_id: UUID,
) -> None:
    db.scalar(select(Account).where(Account.id == account_id).with_for_update())
    method = db.scalar(
        select(DemoPaymentMethod)
        .where(
            DemoPaymentMethod.id == payment_method_id,
            DemoPaymentMethod.account_id == account_id,
        )
        .with_for_update()
    )
    if method is None:
        raise APIError(404, "NOT_FOUND", "The requested payment method was not found.")
    was_default = method.is_default
    db.delete(method)
    db.flush()
    if was_default:
        replacement = db.scalar(
            select(DemoPaymentMethod)
            .where(DemoPaymentMethod.account_id == account_id)
            .order_by(
                DemoPaymentMethod.created_at.desc(), DemoPaymentMethod.id.desc()
            )
            .limit(1)
            .with_for_update()
        )
        if replacement is not None:
            replacement.is_default = True
            db.flush()


def list_offers(db: Session) -> SubscriptionOffersResponse:
    offers = db.scalars(
        select(SubscriptionPlan)
        .where(SubscriptionPlan.available.is_(True))
        .order_by(SubscriptionPlan.id)
    ).all()
    if not offers:
        raise APIError(
            503,
            "SUBSCRIPTION_UNAVAILABLE",
            "Subscription offers are not configured.",
        )
    return SubscriptionOffersResponse(
        mode="demonstration",
        payment_processing=False,
        offers=[offer_response(offer) for offer in offers],
    )


def current_account_plan(
    db: Session,
    account_id: UUID,
    *,
    now: datetime | None = None,
) -> tuple[Account, SubscriptionPlan]:
    account = db.scalar(
        select(Account)
        .where(Account.id == account_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if account is None:
        raise APIError(404, "NOT_FOUND", "The requested account was not found.")

    moment = now or utc_now()
    if account.subscription_expires_at is not None:
        expires_at = account.subscription_expires_at
        if expires_at <= moment:
            account.subscription_plan_id = DEFAULT_PLAN_ID
            account.subscription_effective_at = expires_at
            account.subscription_expires_at = None
            db.flush()

    offer = get_offer(db, account.subscription_plan_id)
    if offer is None:
        raise APIError(
            503,
            "SUBSCRIPTION_UNAVAILABLE",
            "The account's current subscription offer is not configured.",
        )
    return account, offer


def account_has_capability(
    db: Session,
    account_id: UUID,
    capability: str,
    *,
    now: datetime | None = None,
) -> bool:
    _account, offer = current_account_plan(db, account_id, now=now)
    return bool(offer.capabilities.get(capability, False))


def current_subscription_response(
    db: Session,
    account_id: UUID,
) -> CurrentSubscriptionResponse:
    account, offer = current_account_plan(db, account_id)
    owned_playlists = db.scalar(
        select(func.count(Playlist.id)).where(
            Playlist.owner_account_id == account_id
        )
    )
    return CurrentSubscriptionResponse(
        mode="demonstration",
        paid_activation=False,
        current_offer=offer_response(offer),
        effective_at=account.subscription_effective_at,
        expires_at=account.subscription_expires_at,
        usage=SubscriptionUsage(owned_playlists=owned_playlists or 0),
        entitlements=dict(offer.capabilities),
    )


def change_plan(
    db: Session,
    account_id: UUID,
    body: PlanChangeRequest,
) -> PlanChangeResponse:
    account, current_offer = current_account_plan(db, account_id)
    fingerprint = plan_request_fingerprint(body.plan_id)
    previous = db.scalar(
        select(PlanChangeOperation).where(
            PlanChangeOperation.account_id == account_id,
            PlanChangeOperation.operation_id == body.operation_id,
        )
    )
    if previous is not None:
        if previous.request_fingerprint != fingerprint:
            raise APIError(
                409,
                "IDEMPOTENCY_CONFLICT",
                "The operation ID was already used for a different request.",
            )
        return PlanChangeResponse(
            offer=offer_response(require_offer(db, previous.result_plan_id)),
            effective_at=previous.result_effective_at,
            expires_at=previous.result_expires_at,
            changed=previous.result_changed,
        )

    target_offer = require_offer(db, body.plan_id)
    if target_offer.id == "plus" and current_offer.id != "plus":
        saved_method_id = db.scalar(
            select(DemoPaymentMethod.id)
            .where(DemoPaymentMethod.account_id == account_id)
            .limit(1)
        )
        if saved_method_id is None:
            raise APIError(
                403,
                "PAYMENT_METHOD_REQUIRED",
                "Save a demo payment method before activating Plus (Demo).",
            )
    if target_offer.id == current_offer.id:
        effective_at = account.subscription_effective_at
        expires_at = account.subscription_expires_at
        changed = False
    else:
        effective_at = utc_now()
        expires_at = (
            effective_at + timedelta(days=target_offer.demo_duration_days)
            if target_offer.demo_duration_days is not None
            else None
        )
        account.subscription_plan_id = target_offer.id
        account.subscription_effective_at = effective_at
        account.subscription_expires_at = expires_at
        changed = True

    operation = PlanChangeOperation(
        account_id=account_id,
        operation_id=body.operation_id,
        request_fingerprint=fingerprint,
        result_plan_id=target_offer.id,
        result_effective_at=effective_at,
        result_expires_at=expires_at,
        result_changed=changed,
    )
    db.add(operation)
    db.flush()
    return PlanChangeResponse(
        offer=offer_response(target_offer),
        effective_at=effective_at,
        expires_at=expires_at,
        changed=changed,
    )


def seed_demo_offers(db: Session) -> None:
    """Insert or update the deterministic demonstration offer definitions."""
    definitions = (
        {
            "id": "free",
            "name": "Free",
            "description": "Core Cuevo functionality with no payment required.",
            "billing_mode": "demonstration",
            "capabilities": {INVITED_EDIT_CAPABILITY: False},
            "limits": {},
            "demo_duration_days": None,
            "available": True,
        },
        {
            "id": "plus",
            "name": "Plus (Demo)",
            "description": (
                "30-day Plus demo; a saved demo payment method is required. "
                "The first month is free; 99 DH/month afterward is informational. "
                "No charge or automatic renewal follows."
            ),
            "billing_mode": "demonstration",
            "capabilities": {INVITED_EDIT_CAPABILITY: True},
            "limits": {},
            "demo_duration_days": 30,
            "available": True,
        },
    )
    for definition in definitions:
        offer = db.get(SubscriptionPlan, definition["id"])
        if offer is None:
            db.add(SubscriptionPlan(**definition))
        else:
            for key, value in definition.items():
                if key != "id":
                    setattr(offer, key, value)
    db.flush()
