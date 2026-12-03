import hashlib
import json
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.errors import APIError
from app.auth.models import Account
from app.auth.security import utc_now
from app.playlists.models import Playlist
from app.subscriptions.models import PlanChangeOperation, SubscriptionPlan
from app.subscriptions.schemas import (
    CurrentSubscriptionResponse,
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
    )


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
                "Demonstrates the optional invited-only playlist editing policy; "
                "this is not a paid activation."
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
