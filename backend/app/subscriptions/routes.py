from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.dependencies import Principal, current_principal
from app.db.session import get_db
from app.subscriptions.schemas import (
    CurrentSubscriptionResponse,
    PlanChangeRequest,
    PlanChangeResponse,
    SubscriptionOffersResponse,
)
from app.subscriptions.service import (
    change_plan,
    current_subscription_response,
    list_offers,
)


router = APIRouter(prefix="/api/v1/subscriptions", tags=["subscriptions"])


@router.get("/offers", response_model=SubscriptionOffersResponse)
def get_subscription_offers(
    db: Session = Depends(get_db),
) -> SubscriptionOffersResponse:
    return list_offers(db)


@router.get("/me", response_model=CurrentSubscriptionResponse)
def get_current_subscription(
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> CurrentSubscriptionResponse:
    return current_subscription_response(db, principal.account.id)


@router.post("/me/change", response_model=PlanChangeResponse)
def change_current_subscription(
    body: PlanChangeRequest,
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> PlanChangeResponse:
    response = change_plan(db, principal.account.id, body)
    db.commit()
    return response
