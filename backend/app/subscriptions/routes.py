from uuid import UUID

from fastapi import APIRouter, Depends, Path, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import Principal, current_principal
from app.db.session import get_db
from app.subscriptions.schemas import (
    CurrentSubscriptionResponse,
    DemoPaymentMethodCreate,
    DemoPaymentMethodListResponse,
    DemoPaymentMethodResponse,
    PlanChangeRequest,
    PlanChangeResponse,
    SubscriptionOffersResponse,
)
from app.subscriptions.service import (
    change_plan,
    current_subscription_response,
    list_offers,
    add_demo_payment_method,
    delete_demo_payment_method,
    list_demo_payment_methods,
    make_demo_payment_method_default,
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


@router.post(
    "/me/payment-methods",
    response_model=DemoPaymentMethodResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_current_demo_payment_method(
    body: DemoPaymentMethodCreate,
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> DemoPaymentMethodResponse:
    return add_demo_payment_method(db, principal.account.id, body.card_number)


@router.get("/me/payment-methods", response_model=DemoPaymentMethodListResponse)
def get_current_demo_payment_methods(
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> DemoPaymentMethodListResponse:
    return list_demo_payment_methods(db, principal.account.id)


@router.patch(
    "/me/payment-methods/{paymentMethodId}/default",
    response_model=DemoPaymentMethodResponse,
)
def select_current_demo_payment_method(
    payment_method_id: UUID = Path(alias="paymentMethodId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> DemoPaymentMethodResponse:
    return make_demo_payment_method_default(
        db, principal.account.id, payment_method_id
    )


@router.delete(
    "/me/payment-methods/{paymentMethodId}", status_code=status.HTTP_204_NO_CONTENT
)
def remove_current_demo_payment_method(
    payment_method_id: UUID = Path(alias="paymentMethodId"),
    principal: Principal = Depends(current_principal),
    db: Session = Depends(get_db),
) -> Response:
    delete_demo_payment_method(db, principal.account.id, payment_method_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
