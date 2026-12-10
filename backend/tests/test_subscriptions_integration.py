from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.email import InMemoryEmailDelivery
from app.auth.models import Account
from app.auth.security import utc_now
from app.catalog.importer import seed_demo_catalog
from app.catalog.models import Song
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_db_engine
from app.main import create_app
from app.playlists.models import Playlist
from app.subscriptions.service import seed_demo_offers
from app.subscriptions.models import DemoPaymentMethod


@pytest.fixture
def subscription_api():
    engine = get_db_engine()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        seed_demo_catalog(db)
        seed_demo_offers(db)
        db.commit()
    delivery = InMemoryEmailDelivery()
    app = create_app(get_settings(), email_delivery=delivery)
    client = TestClient(app, raise_server_exceptions=False)
    try:
        yield client, delivery, engine, app
    finally:
        client.close()
        Base.metadata.drop_all(engine)


def _create_user(
    client: TestClient,
    delivery: InMemoryEmailDelivery,
    email: str,
) -> tuple[UUID, dict[str, str]]:
    password = "subscription-test-password"
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password},
    )
    assert registered.status_code == 201, registered.text
    challenge = registered.json()
    verified = client.post(
        "/api/v1/auth/email/verify",
        json={
            "email": email,
            "challengeId": challenge["challengeId"],
            "code": delivery.messages[-1].code,
        },
    )
    assert verified.status_code == 200, verified.text
    logged_in = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert logged_in.status_code == 200, logged_in.text
    return UUID(verified.json()["id"]), {
        "Authorization": f"Bearer {logged_in.json()['accessToken']}"
    }


def _switch_plan(
    client: TestClient,
    headers: dict[str, str],
    plan_id: str,
    operation_id: UUID | None = None,
):
    return client.post(
        "/api/v1/subscriptions/me/change",
        headers=headers,
        json={"operationId": str(operation_id or uuid4()), "planId": plan_id},
    )


def _login(
    client: TestClient,
    email: str,
) -> dict[str, str]:
    logged_in = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "subscription-test-password"},
    )
    assert logged_in.status_code == 200, logged_in.text
    return {"Authorization": f"Bearer {logged_in.json()['accessToken']}"}


def _add_demo_method(
    client: TestClient,
    headers: dict[str, str],
    card_number: str = "1234567890123",
):
    return client.post(
        "/api/v1/subscriptions/me/payment-methods",
        headers=headers,
        json={"cardNumber": card_number},
    )


def test_offers_and_current_free_subscription_are_explicitly_demo_only(
    subscription_api,
) -> None:
    client, delivery, _engine, _app = subscription_api
    offers = client.get("/api/v1/subscriptions/offers")
    assert offers.status_code == 200, offers.text
    offer_body = offers.json()
    assert offer_body["mode"] == "demonstration"
    assert offer_body["paymentProcessing"] is False
    assert {offer["planId"] for offer in offer_body["offers"]} == {"free", "plus"}
    assert all(offer["paymentRequired"] is False for offer in offer_body["offers"])
    plus_offer = next(offer for offer in offer_body["offers"] if offer["planId"] == "plus")
    assert plus_offer["paymentMethodRequired"] is True
    assert plus_offer["firstMonthFree"] is True
    assert plus_offer["demoDurationDays"] == 30
    assert plus_offer["postDemoPriceDisplay"] == "99 DH/month"
    assert plus_offer["autoRenew"] is False
    assert all("amount" not in offer and "currency" not in offer for offer in offer_body["offers"])
    assert all(offer["limits"] == {} for offer in offer_body["offers"])
    assert client.get("/api/v1/subscriptions/me").status_code == 401

    _account_id, headers = _create_user(
        client, delivery, "subscription-free@example.com"
    )
    invalid_offer = _switch_plan(client, headers, "not-an-offer")
    assert invalid_offer.status_code == 404
    assert invalid_offer.json()["error"]["code"] == "OFFER_NOT_FOUND"
    current = client.get("/api/v1/subscriptions/me", headers=headers)
    assert current.status_code == 200, current.text
    assert current.json()["currentOffer"]["planId"] == "free"
    assert current.json()["paidActivation"] is False
    assert current.json()["expiresAt"] is None
    assert current.json()["usage"] == {"ownedPlaylists": 0}
    assert current.json()["entitlements"]["playlist_invited_edit"] is False


def test_demo_payment_methods_are_private_masked_selectable_and_deletion_is_nonrenewing(
    subscription_api,
) -> None:
    client, delivery, engine, _app = subscription_api
    account_id, headers = _create_user(
        client, delivery, "subscription-payment-owner@example.com"
    )
    _other_id, other_headers = _create_user(
        client, delivery, "subscription-payment-other@example.com"
    )

    assert client.get("/api/v1/subscriptions/me/payment-methods").status_code == 401
    blocked = _switch_plan(client, headers, "plus")
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "PAYMENT_METHOD_REQUIRED"
    assert "demo payment method" in blocked.json()["error"]["message"].lower()
    assert (
        client.get("/api/v1/subscriptions/me", headers=headers)
        .json()["currentOffer"]["planId"]
        == "free"
    )
    assert (
        _switch_plan(client, other_headers, "plus").json()["error"]["code"]
        == "PAYMENT_METHOD_REQUIRED"
    )

    first_number = "1234567890123"
    first_response = _add_demo_method(client, headers, first_number)
    assert first_response.status_code == 201, first_response.text
    first = first_response.json()
    assert first["brand"] == "demo"
    assert first["lastFour"] == first_number[-4:]
    assert first["isDefault"] is True
    assert first_number not in first_response.text
    assert all(
        key not in first for key in ("cardNumber", "cvv", "cardholderName")
    )

    invalid = client.post(
        "/api/v1/subscriptions/me/payment-methods",
        headers=headers,
        json={
            "cardNumber": "9999999999999999",
            "cvv": "789",
            "cardholderName": "Sensitive Name",
        },
    )
    assert invalid.status_code == 422
    assert "9999999999999999" not in invalid.text
    assert "789" not in invalid.text
    assert "Sensitive Name" not in invalid.text

    second_number = "9876543210987654321"
    second_response = _add_demo_method(client, headers, second_number)
    assert second_response.status_code == 201, second_response.text
    second = second_response.json()
    assert second["lastFour"] == second_number[-4:]
    assert second["isDefault"] is False
    assert second_number not in second_response.text

    isolated = client.get(
        "/api/v1/subscriptions/me/payment-methods", headers=other_headers
    )
    assert isolated.status_code == 200
    assert isolated.json() == {"items": [], "defaultPaymentMethodId": None}
    assert client.patch(
        f"/api/v1/subscriptions/me/payment-methods/{first['id']}/default",
        headers=other_headers,
    ).status_code == 404
    assert client.delete(
        f"/api/v1/subscriptions/me/payment-methods/{first['id']}",
        headers=other_headers,
    ).status_code == 404
    assert _switch_plan(client, other_headers, "plus").json()["error"]["code"] == (
        "PAYMENT_METHOD_REQUIRED"
    )

    selected = client.patch(
        f"/api/v1/subscriptions/me/payment-methods/{second['id']}/default",
        headers=headers,
    )
    assert selected.status_code == 200, selected.text
    assert selected.json()["isDefault"] is True
    methods = client.get(
        "/api/v1/subscriptions/me/payment-methods", headers=headers
    )
    assert methods.status_code == 200
    assert methods.json()["defaultPaymentMethodId"] == second["id"]
    assert {item["id"] for item in methods.json()["items"]} == {
        first["id"],
        second["id"],
    }
    assert first_number not in methods.text
    assert second_number not in methods.text

    logout = client.post("/api/v1/auth/logout", headers=headers)
    assert logout.status_code == 204
    headers = _login(client, "subscription-payment-owner@example.com")
    persisted = client.get(
        "/api/v1/subscriptions/me/payment-methods", headers=headers
    )
    assert persisted.status_code == 200
    assert persisted.json() == methods.json()

    operation_id = uuid4()
    plus = _switch_plan(client, headers, "plus", operation_id)
    assert plus.status_code == 200, plus.text
    assert plus.json()["mode"] == "demonstration"
    assert plus.json()["paidActivation"] is False
    assert plus.json()["offer"]["paymentRequired"] is False
    assert plus.json()["expiresAt"] is not None
    replay = _switch_plan(client, headers, "plus", operation_id)
    assert replay.status_code == 200
    assert replay.json() == plus.json()

    deleted_default = client.delete(
        f"/api/v1/subscriptions/me/payment-methods/{second['id']}",
        headers=headers,
    )
    assert deleted_default.status_code == 204
    promoted = client.get(
        "/api/v1/subscriptions/me/payment-methods", headers=headers
    )
    assert promoted.status_code == 200
    assert promoted.json()["defaultPaymentMethodId"] == first["id"]
    assert promoted.json()["items"][0]["isDefault"] is True
    current_plus = client.get("/api/v1/subscriptions/me", headers=headers)
    assert current_plus.status_code == 200
    assert current_plus.json()["currentOffer"]["planId"] == "plus"
    assert current_plus.json()["expiresAt"] == plus.json()["expiresAt"]

    deleted_last = client.delete(
        f"/api/v1/subscriptions/me/payment-methods/{first['id']}",
        headers=headers,
    )
    assert deleted_last.status_code == 204
    empty = client.get(
        "/api/v1/subscriptions/me/payment-methods", headers=headers
    )
    assert empty.json() == {"items": [], "defaultPaymentMethodId": None}
    still_plus = client.get("/api/v1/subscriptions/me", headers=headers)
    assert still_plus.status_code == 200
    assert still_plus.json()["currentOffer"]["planId"] == "plus"

    expiry = utc_now() - timedelta(seconds=1)
    with Session(engine) as db:
        account = db.get(Account, account_id)
        assert account is not None
        account.subscription_effective_at = expiry - timedelta(days=30)
        account.subscription_expires_at = expiry
        db.commit()
    expired = client.get("/api/v1/subscriptions/me", headers=headers)
    assert expired.status_code == 200
    assert expired.json()["currentOffer"]["planId"] == "free"
    denied_after_expiry = _switch_plan(client, headers, "plus")
    assert denied_after_expiry.status_code == 403
    assert denied_after_expiry.json()["error"]["code"] == "PAYMENT_METHOD_REQUIRED"

    columns = set(DemoPaymentMethod.__table__.columns.keys())
    assert columns == {"id", "account_id", "last_four", "is_default", "created_at"}


def test_switching_is_persistent_idempotent_and_concurrent(subscription_api) -> None:
    client, delivery, _engine, app = subscription_api
    _account_id, headers = _create_user(
        client, delivery, "subscription-persistence@example.com"
    )
    saved = _add_demo_method(client, headers)
    assert saved.status_code == 201, saved.text
    operation_id = uuid4()
    body = {"operationId": str(operation_id), "planId": "plus"}

    def switch():
        with TestClient(app, raise_server_exceptions=False) as concurrent_client:
            return concurrent_client.post(
                "/api/v1/subscriptions/me/change",
                headers=headers,
                json=body,
            )

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _index: switch(), range(2)))
    assert all(result.status_code == 200 for result in results), [
        result.text for result in results
    ]
    assert results[0].json() == results[1].json()
    plus = results[0].json()
    assert plus["offer"]["planId"] == "plus"
    assert plus["mode"] == "demonstration"
    assert plus["paidActivation"] is False
    assert plus["changed"] is True
    assert plus["expiresAt"] is not None
    assert plus["offer"]["demoDurationDays"] == 30

    replay = _switch_plan(client, headers, "plus", operation_id)
    assert replay.status_code == 200
    assert replay.json() == plus
    conflict = _switch_plan(client, headers, "free", operation_id)
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    old_token = client.post("/api/v1/auth/logout", headers=headers)
    assert old_token.status_code == 204
    assert client.get("/api/v1/subscriptions/me", headers=headers).status_code == 401
    relogin_headers = _login(client, "subscription-persistence@example.com")
    current = client.get("/api/v1/subscriptions/me", headers=relogin_headers)
    assert current.status_code == 200, current.text
    assert current.json()["currentOffer"]["planId"] == "plus"
    assert current.json()["entitlements"]["playlist_invited_edit"] is True

    downgraded = _switch_plan(client, relogin_headers, "free")
    assert downgraded.status_code == 200, downgraded.text
    assert downgraded.json()["offer"]["planId"] == "free"
    assert downgraded.json()["changed"] is True
    assert downgraded.json()["expiresAt"] is None
    no_op = _switch_plan(client, relogin_headers, "free")
    assert no_op.status_code == 200, no_op.text
    assert no_op.json()["changed"] is False


def test_plus_demo_expires_back_to_free(subscription_api) -> None:
    client, delivery, engine, _app = subscription_api
    account_id, headers = _create_user(
        client, delivery, "subscription-expiry@example.com"
    )
    assert _add_demo_method(client, headers).status_code == 201
    changed = _switch_plan(client, headers, "plus")
    assert changed.status_code == 200, changed.text
    expiry = utc_now() - timedelta(seconds=1)
    with Session(engine) as db:
        account = db.scalar(select(Account).where(Account.id == account_id))
        assert account is not None
        account.subscription_effective_at = expiry - timedelta(days=30)
        account.subscription_expires_at = expiry
        db.commit()

    expired = client.get("/api/v1/subscriptions/me", headers=headers)
    assert expired.status_code == 200, expired.text
    assert expired.json()["currentOffer"]["planId"] == "free"
    effective_at = expired.json()["effectiveAt"].replace("Z", "+00:00")
    assert datetime.fromisoformat(effective_at) == expiry
    assert expired.json()["expiresAt"] is None
    assert expired.json()["entitlements"]["playlist_invited_edit"] is False

    with Session(engine) as db:
        account = db.scalar(select(Account).where(Account.id == account_id))
        assert account is not None
        assert account.subscription_plan_id == "free"
        assert account.subscription_expires_at is None


def test_plus_capability_stays_separate_from_private_access_and_vote_eligibility(
    subscription_api,
) -> None:
    client, delivery, engine, _app = subscription_api
    owner_id, owner_headers = _create_user(
        client, delivery, "subscription-owner@example.com"
    )
    invitee_id, invitee_headers = _create_user(
        client, delivery, "subscription-invitee@example.com"
    )
    _stranger_id, stranger_headers = _create_user(
        client, delivery, "subscription-stranger@example.com"
    )
    assert _add_demo_method(client, owner_headers).status_code == 201
    assert _switch_plan(client, owner_headers, "plus").status_code == 200

    playlist_created = client.post(
        "/api/v1/playlists",
        headers=owner_headers,
        json={
            "name": "Private collaborators",
            "visibility": "private",
            "editPolicy": "collaborators",
            "operationId": str(uuid4()),
        },
    )
    assert playlist_created.status_code == 201, playlist_created.text
    playlist_id = playlist_created.json()["id"]
    assert (
        client.get(f"/api/v1/playlists/{playlist_id}", headers=stranger_headers)
        .status_code
        == 404
    )

    invitation = client.post(
        f"/api/v1/playlists/{playlist_id}/invitations",
        headers=owner_headers,
        json={
            "expectedRevision": "1",
            "operationId": str(uuid4()),
            "inviteeAccountId": str(invitee_id),
        },
    )
    assert invitation.status_code == 201, invitation.text
    accepted = client.post(
        f"/api/v1/playlists/invitations/{invitation.json()['id']}/respond",
        headers=invitee_headers,
        json={
            "expectedRevision": "2",
            "operationId": str(uuid4()),
            "response": "accepted",
        },
    )
    assert accepted.status_code == 200, accepted.text
    assert (
        client.get(f"/api/v1/playlists/{playlist_id}", headers=invitee_headers)
        .json()["permissions"]["canEdit"]
        is True
    )

    ineligible_room = client.post(
        "/api/v1/rooms",
        headers=owner_headers,
        json={
            "name": "Plus cannot change vote policy",
            "voteEligibility": "invitees",
            "operationId": str(uuid4()),
        },
    )
    assert ineligible_room.status_code == 403
    assert ineligible_room.json()["error"]["code"] == "LICENSE_REQUIRED"

    with Session(engine) as db:
        song_ids = [str(song_id) for song_id in db.scalars(select(Song.id)).all()]
    existing_add = client.post(
        f"/api/v1/playlists/{playlist_id}/entries",
        headers=invitee_headers,
        json={
            "expectedRevision": "3",
            "operationId": str(uuid4()),
            "songIds": [song_ids[0]],
        },
    )
    assert existing_add.status_code == 200, existing_add.text
    queued_add = {
        "expectedRevision": existing_add.json()["revision"],
        "operationId": str(uuid4()),
        "songIds": [song_ids[1]],
    }
    downgrade = _switch_plan(client, owner_headers, "free")
    assert downgrade.status_code == 200, downgrade.text

    replay_after_downgrade = client.post(
        f"/api/v1/playlists/{playlist_id}/entries",
        headers=invitee_headers,
        json=queued_add,
    )
    assert replay_after_downgrade.status_code == 403
    assert replay_after_downgrade.json()["error"]["code"] == "FORBIDDEN"
    snapshot = client.get(f"/api/v1/playlists/{playlist_id}", headers=owner_headers)
    assert snapshot.status_code == 200
    assert [entry["songId"] for entry in snapshot.json()["entries"]] == [
        song_ids[0]
    ]
    assert snapshot.json()["permissions"]["canManage"] is True
    invitee_snapshot = client.get(
        f"/api/v1/playlists/{playlist_id}", headers=invitee_headers
    )
    assert invitee_snapshot.status_code == 200
    assert invitee_snapshot.json()["permissions"]["canRead"] is True
    assert invitee_snapshot.json()["permissions"]["canEdit"] is False

    free_create = client.post(
        "/api/v1/playlists",
        headers=owner_headers,
        json={"name": "Free still creates", "operationId": str(uuid4())},
    )
    assert free_create.status_code == 201, free_create.text
    free_policy = client.post(
        "/api/v1/playlists",
        headers=owner_headers,
        json={
            "name": "Free cannot select the optional policy",
            "editPolicy": "collaborators",
            "operationId": str(uuid4()),
        },
    )
    assert free_policy.status_code == 403
    assert free_policy.json()["error"]["code"] == "LICENSE_REQUIRED"

    with Session(engine) as db:
        saved = db.get(Playlist, UUID(playlist_id))
        assert saved is not None
        assert saved.edit_policy == "collaborators"
    assert owner_id != invitee_id
