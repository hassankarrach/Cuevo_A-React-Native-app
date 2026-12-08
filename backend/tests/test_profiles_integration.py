from io import BytesIO
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.email import InMemoryEmailDelivery
from app.auth.models import Account
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_db_engine
from app.main import create_app
from app.profiles.models import Profile, ProfileAvatar


MAX_AVATAR_BYTES = 2 * 1024 * 1024


def _image_bytes(image_format: str = "PNG") -> bytes:
    image = Image.new("RGB", (4, 4), (30, 80, 120))
    output = BytesIO()
    image.save(output, format=image_format)
    return output.getvalue()


@pytest.fixture
def profile_api():
    engine = get_db_engine()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    delivery = InMemoryEmailDelivery()
    app = create_app(get_settings(), email_delivery=delivery)
    client = TestClient(app, raise_server_exceptions=False)
    try:
        yield client, delivery
    finally:
        client.close()
        Base.metadata.drop_all(engine)


def _create_user(
    client: TestClient,
    delivery: InMemoryEmailDelivery,
    email: str,
) -> tuple[str, dict[str, str]]:
    password = "profile-test-password"
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password},
    )
    assert registered.status_code == 201, registered.text
    challenge = registered.json()
    code = delivery.messages[-1].code
    verified = client.post(
        "/api/v1/auth/email/verify",
        json={
            "email": email,
            "challengeId": challenge["challengeId"],
            "code": code,
        },
    )
    assert verified.status_code == 200, verified.text
    logged_in = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert logged_in.status_code == 200, logged_in.text
    return verified.json()["id"], {
        "Authorization": f"Bearer {logged_in.json()['accessToken']}"
    }


@pytest.mark.parametrize(
    ("privacy", "friend_can_view", "stranger_can_view"),
    [
        ("public", True, True),
        ("friends", True, False),
        ("private", False, False),
    ],
)
def test_profile_private_fields_follow_visibility_for_owner_friend_and_stranger(
    profile_api,
    privacy: str,
    friend_can_view: bool,
    stranger_can_view: bool,
) -> None:
    client, delivery = profile_api
    owner_id, owner_headers = _create_user(
        client, delivery, f"owner-{privacy}@example.com"
    )
    friend_id, friend_headers = _create_user(
        client, delivery, f"friend-{privacy}@example.com"
    )
    _stranger_id, stranger_headers = _create_user(
        client, delivery, f"stranger-{privacy}@example.com"
    )

    created = client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={
            "displayName": "Owner Profile",
            "username": f"owner_{privacy}",
            "bio": "private bio",
            "location": "Wellington",
        },
    )
    assert created.status_code == 200, created.text
    assert created.json()["privacy"] == "public"
    assert created.json()["bio"] == "private bio"
    assert client.put(
        "/api/v1/me/music-preferences",
        headers=owner_headers,
        json={"preferredGenres": ["Jazz", "Ambient"]},
    ).status_code == 200
    privacy_response = client.patch(
        "/api/v1/me/privacy",
        headers=owner_headers,
        json={"privacy": privacy},
    )
    assert privacy_response.status_code == 200, privacy_response.text

    request = client.post(
        "/api/v1/friend-requests",
        headers=friend_headers,
        json={"targetAccountId": owner_id},
    )
    assert request.status_code == 201, request.text
    accepted = client.post(
        f"/api/v1/friend-requests/{request.json()['id']}/accept",
        headers=owner_headers,
    )
    assert accepted.status_code == 200, accepted.text

    own = client.get("/api/v1/me/profile", headers=owner_headers)
    friend = client.get(f"/api/v1/profiles/{owner_id}", headers=friend_headers)
    stranger = client.get(f"/api/v1/profiles/{owner_id}", headers=stranger_headers)
    assert own.status_code == friend.status_code == stranger.status_code == 200
    assert {"bio", "location", "preferredGenres"} <= own.json().keys()
    assert ("bio" in friend.json()) is friend_can_view
    assert ("location" in friend.json()) is friend_can_view
    assert ("preferredGenres" in friend.json()) is friend_can_view
    assert ("bio" in stranger.json()) is stranger_can_view
    assert ("location" in stranger.json()) is stranger_can_view
    assert ("preferredGenres" in stranger.json()) is stranger_can_view
    for response in (friend.json(), stranger.json()):
        assert response["displayName"] == "Owner Profile"
        assert response["username"] == f"owner_{privacy}"
        assert response["privacy"] == privacy
        assert response["permissions"]["canEdit"] is False
    assert own.json()["permissions"]["canEdit"] is True
    assert own.json()["permissions"]["canViewPrivateFields"] is True
    if privacy == "friends":
        removed = client.delete(
            f"/api/v1/friends/{friend_id}",
            headers=owner_headers,
        )
        assert removed.status_code == 204
        after_unfriend = client.get(
            f"/api/v1/profiles/{owner_id}",
            headers=friend_headers,
        )
        assert after_unfriend.status_code == 200
        assert "bio" not in after_unfriend.json()
        assert after_unfriend.json()["relationshipStatus"] == "none"

    account_state = client.get("/api/v1/me", headers=owner_headers)
    assert account_state.status_code == 200
    assert account_state.json()["emailVerified"] is True
    assert account_state.json()["profileCompleted"] is False
    assert friend_id != owner_id


def test_friendship_request_lifecycle_crossed_requests_and_authorization(profile_api) -> None:
    client, delivery = profile_api
    alice_id, alice_headers = _create_user(client, delivery, "alice@example.com")
    bob_id, bob_headers = _create_user(client, delivery, "bob@example.com")
    carol_id, carol_headers = _create_user(client, delivery, "carol@example.com")

    first = client.post(
        "/api/v1/friend-requests",
        headers=alice_headers,
        json={"targetAccountId": bob_id},
    )
    assert first.status_code == 201
    request_id = first.json()["id"]
    assert first.json()["status"] == "outgoing_pending"
    assert client.post(
        "/api/v1/friend-requests",
        headers=alice_headers,
        json={"targetAccountId": bob_id},
    ).json()["error"]["code"] == "FRIEND_REQUEST_EXISTS"

    incoming = client.get(
        "/api/v1/friend-requests/incoming",
        headers=bob_headers,
    )
    outgoing = client.get(
        "/api/v1/friend-requests/outgoing",
        headers=alice_headers,
    )
    assert incoming.json()["items"][0]["accountId"] == alice_id
    assert outgoing.json()["items"][0]["accountId"] == bob_id
    assert client.post(
        f"/api/v1/friend-requests/{request_id}/accept",
        headers=carol_headers,
    ).status_code == 404
    assert client.post(
        f"/api/v1/friend-requests/{request_id}/accept",
        headers=alice_headers,
    ).status_code == 403
    assert client.post(
        f"/api/v1/friend-requests/{request_id}/decline",
        headers=alice_headers,
    ).status_code == 403
    assert client.post(
        f"/api/v1/friend-requests/{request_id}/cancel",
        headers=bob_headers,
    ).status_code == 403
    accepted = client.post(
        f"/api/v1/friend-requests/{request_id}/accept",
        headers=bob_headers,
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "friends"
    assert client.get(
        f"/api/v1/friends/{bob_id}/relationship",
        headers=alice_headers,
    ).json()["status"] == "friends"
    assert client.get("/api/v1/friends", headers=alice_headers).json()["items"][0][
        "accountId"
    ] == bob_id
    assert client.post(
        f"/api/v1/friend-requests/{request_id}/accept",
        headers=bob_headers,
    ).status_code == 409
    assert client.delete(
        f"/api/v1/friends/{bob_id}",
        headers=carol_headers,
    ).status_code == 404
    assert client.get(
        f"/api/v1/friends/{bob_id}/relationship",
        headers=alice_headers,
    ).json()["status"] == "friends"

    assert client.delete(f"/api/v1/friends/{bob_id}", headers=alice_headers).status_code == 204
    assert client.get(
        f"/api/v1/friends/{bob_id}/relationship",
        headers=alice_headers,
    ).json()["status"] == "none"
    assert client.delete(f"/api/v1/friends/{bob_id}", headers=alice_headers).status_code == 404

    declined_request = client.post(
        "/api/v1/friend-requests",
        headers=bob_headers,
        json={"targetAccountId": alice_id},
    )
    assert client.post(
        f"/api/v1/friend-requests/{declined_request.json()['id']}/decline",
        headers=alice_headers,
    ).json()["status"] == "none"

    cancelled_request = client.post(
        "/api/v1/friend-requests",
        headers=alice_headers,
        json={"targetAccountId": bob_id},
    )
    assert client.post(
        f"/api/v1/friend-requests/{cancelled_request.json()['id']}/cancel",
        headers=alice_headers,
    ).json()["status"] == "none"

    assert client.post(
        "/api/v1/friend-requests",
        headers=alice_headers,
        json={"targetAccountId": carol_id},
    ).status_code == 201
    crossed = client.post(
        "/api/v1/friend-requests",
        headers=carol_headers,
        json={"targetAccountId": alice_id},
    )
    assert crossed.status_code == 201
    assert crossed.json()["status"] == "friends"
    assert client.get(
        f"/api/v1/friends/{carol_id}/relationship",
        headers=alice_headers,
    ).json()["status"] == "friends"


def test_friend_request_and_acceptance_notifications(profile_api) -> None:
    client, delivery = profile_api
    alice_id, alice_headers = _create_user(
        client, delivery, "friend-notification-alice@example.com"
    )
    bob_id, bob_headers = _create_user(
        client, delivery, "friend-notification-bob@example.com"
    )
    carol_id, carol_headers = _create_user(
        client, delivery, "friend-notification-carol@example.com"
    )
    for account_id, headers, username in (
        (alice_id, alice_headers, "friend_notice_alice"),
        (bob_id, bob_headers, "friend_notice_bob"),
        (carol_id, carol_headers, "friend_notice_carol"),
    ):
        profile = client.patch(
            "/api/v1/me/profile",
            headers=headers,
            json={
                "displayName": username.replace("_", " ").title(),
                "username": username,
            },
        )
        assert profile.status_code == 200, profile.text
        assert profile.json()["accountId"] == str(account_id)

    before = client.get(
        "/api/v1/notifications/unread-count", headers=bob_headers
    ).json()["unreadCount"]
    sent = client.post(
        "/api/v1/friend-requests",
        headers=alice_headers,
        json={"targetAccountId": str(bob_id)},
    )
    assert sent.status_code == 201
    inbox = client.get(
        "/api/v1/notifications", headers=bob_headers, params={"status": "unread"}
    ).json()["items"]
    assert len(inbox) == 1
    assert inbox[0]["kind"] == "friend_request"
    assert inbox[0]["actor"]["accountId"] == str(alice_id)
    assert inbox[0]["destination"] == {"type": "profile", "id": str(alice_id)}
    assert inbox[0]["action"] == {
        "type": "friend_request",
        "id": sent.json()["id"],
        "status": "pending",
    }
    assert inbox[0]["details"] == {
        "friendRequestId": sent.json()["id"],
        "friendRequestStatus": "pending",
    }
    assert (
        client.get(
            "/api/v1/notifications/unread-count", headers=bob_headers
        ).json()["unreadCount"]
        == before + 1
    )

    duplicate = client.post(
        "/api/v1/friend-requests",
        headers=alice_headers,
        json={"targetAccountId": str(bob_id)},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "FRIEND_REQUEST_EXISTS"
    assert len(
        client.get(
            "/api/v1/notifications",
            headers=bob_headers,
            params={"status": "unread"},
        ).json()["items"]
    ) == 1

    accepted = client.post(
        f"/api/v1/friend-requests/{sent.json()['id']}/accept",
        headers=bob_headers,
    )
    assert accepted.status_code == 200
    alice_inbox = client.get(
        "/api/v1/notifications",
        headers=alice_headers,
        params={"status": "unread"},
    ).json()["items"]
    assert len(alice_inbox) == 1
    assert alice_inbox[0]["kind"] == "friend_accepted"
    assert alice_inbox[0]["actor"]["accountId"] == str(bob_id)
    assert alice_inbox[0]["destination"] == {"type": "profile", "id": str(bob_id)}
    original_card = client.get("/api/v1/notifications", headers=bob_headers).json()["items"][0]
    assert original_card["action"]["id"] == sent.json()["id"]
    assert original_card["action"]["status"] == "accepted"

    assert client.delete(f"/api/v1/friends/{bob_id}", headers=alice_headers).status_code == 204
    resent = client.post(
        "/api/v1/friend-requests", headers=bob_headers,
        json={"targetAccountId": str(alice_id)},
    )
    assert resent.status_code == 201
    assert resent.json()["id"] != sent.json()["id"]
    assert client.post(
        f"/api/v1/friend-requests/{resent.json()['id']}/decline",
        headers=alice_headers,
    ).status_code == 200
    bob_cards = client.get("/api/v1/notifications", headers=alice_headers).json()["items"]
    declined_card = next(item for item in bob_cards if item["action"]["id"] == resent.json()["id"])
    assert declined_card["action"]["status"] == "declined"

    next_request = client.post(
        "/api/v1/friend-requests", headers=bob_headers,
        json={"targetAccountId": str(alice_id)},
    )
    assert next_request.status_code == 201
    assert client.post(
        f"/api/v1/friend-requests/{next_request.json()['id']}/cancel",
        headers=bob_headers,
    ).status_code == 200
    canceled_cards = client.get("/api/v1/notifications", headers=alice_headers).json()["items"]
    canceled_card = next(item for item in canceled_cards if item["action"]["id"] == next_request.json()["id"])
    assert canceled_card["action"]["status"] == "canceled"

    crossed_first = client.post(
        "/api/v1/friend-requests",
        headers=carol_headers,
        json={"targetAccountId": str(alice_id)},
    )
    assert crossed_first.status_code == 201
    crossed = client.post(
        "/api/v1/friend-requests",
        headers=alice_headers,
        json={"targetAccountId": str(carol_id)},
    )
    assert crossed.status_code == 201
    assert crossed.json()["status"] == "friends"
    carol_inbox = client.get(
        "/api/v1/notifications",
        headers=carol_headers,
        params={"status": "unread"},
    ).json()["items"]
    assert len(carol_inbox) == 1
    assert carol_inbox[0]["kind"] == "friend_accepted"
    assert carol_inbox[0]["actor"]["accountId"] == str(alice_id)


def test_profile_inputs_are_validated_and_actor_ids_are_never_client_controlled(
    profile_api,
) -> None:
    client, delivery = profile_api
    owner_id, owner_headers = _create_user(client, delivery, "profile-owner@example.com")
    _attacker_id, attacker_headers = _create_user(
        client, delivery, "profile-attacker@example.com"
    )

    rejected = client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={
            "displayName": "Owner",
            "username": "bad-name",
            "bio": "should not persist",
        },
    )
    assert rejected.status_code == 422
    non_ascii_username = client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={"displayName": "Owner", "username": "Kelvin"},
    )
    assert non_ascii_username.status_code == 422
    valid = client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={"displayName": "Owner", "username": "owner_user"},
    )
    assert valid.status_code == 200
    assert client.patch(
        "/api/v1/me/profile",
        headers=attacker_headers,
        json={"actorAccountId": owner_id, "displayName": "Takeover"},
    ).status_code == 422
    assert client.get("/api/v1/me/profile", headers=attacker_headers).status_code == 404
    assert client.get(
        f"/api/v1/profiles/{owner_id}",
        headers=owner_headers,
    ).json()["displayName"] == "Owner"
    assert client.patch(
        "/api/v1/me/profile",
        headers=attacker_headers,
        json={"displayName": "Attacker", "username": "OWNER_USER"},
    ).status_code == 409
    assert client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={"username": "renamed_user"},
    ).status_code == 200
    reused = client.patch(
        "/api/v1/me/profile",
        headers=attacker_headers,
        json={"displayName": "Attacker", "username": "OWNER_USER"},
    )
    assert reused.status_code == 200, reused.text
    assert client.put(
        "/api/v1/me/music-preferences",
        headers=owner_headers,
        json={"preferredGenres": ["Jazz", " jazz "]},
    ).status_code == 422
    assert client.put(
        "/api/v1/me/music-preferences",
        headers=owner_headers,
        json={"preferredGenres": ["x" * 51]},
    ).status_code == 422
    assert client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={"displayName": "x" * 41},
    ).status_code == 422
    assert client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={"bio": "x" * 501},
    ).status_code == 422
    assert client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={"location": "x" * 101},
    ).status_code == 422


def test_profile_completion_requires_saved_profile_and_is_idempotent(profile_api) -> None:
    client, delivery = profile_api
    account_id, headers = _create_user(
        client, delivery, "onboarding-profile@example.com"
    )

    missing_profile = client.post(
        "/api/v1/me/onboarding/profile-completed",
        headers=headers,
    )
    assert missing_profile.status_code == 422
    assert missing_profile.json()["error"]["code"] == "VALIDATION_ERROR"
    assert client.get("/api/v1/me", headers=headers).json()["profileCompleted"] is False

    incomplete_profile = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={"displayName": "Onboarding User"},
    )
    assert incomplete_profile.status_code == 422
    still_incomplete = client.post(
        "/api/v1/me/onboarding/profile-completed",
        headers=headers,
    )
    assert still_incomplete.status_code == 422

    saved_profile = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={"displayName": "Onboarding User", "username": "onboarding_user"},
    )
    assert saved_profile.status_code == 200
    assert (
        client.get(f"/api/v1/profiles/{account_id}", headers=headers).status_code
        == 200
    )
    completed = client.post(
        "/api/v1/me/onboarding/profile-completed",
        headers=headers,
    )
    assert completed.status_code == 200
    assert completed.json()["profileCompleted"] is True
    assert completed.json()["onboardingStep"] == "HOME"
    repeated = client.post(
        "/api/v1/me/onboarding/profile-completed",
        headers=headers,
    )
    assert repeated.status_code == 200
    assert repeated.json() == completed.json()
    assert client.get("/api/v1/me/profile", headers=headers).json()["username"] == (
        "onboarding_user"
    )


def test_profile_badges_are_independent_and_plus_expiration_is_enforced(
    profile_api,
) -> None:
    client, delivery = profile_api
    account_id, headers = _create_user(
        client, delivery, "profile-badges@example.com"
    )
    saved = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={"displayName": "Badge User", "username": "badge_user"},
    )
    assert saved.status_code == 200, saved.text
    default_badges = client.get("/api/v1/me/profile", headers=headers).json()
    assert default_badges["isVerified"] is False
    assert default_badges["isPlus"] is False

    with Session(get_db_engine()) as db:
        account = db.get(Account, account_id)
        assert account is not None
        account.subscription_plan_id = "plus"
        account.subscription_expires_at = datetime.now(UTC) + timedelta(days=1)
        db.commit()

    plus_only = client.get("/api/v1/me/profile", headers=headers)
    assert plus_only.status_code == 200
    assert plus_only.json()["isVerified"] is False
    assert plus_only.json()["isPlus"] is True

    with Session(get_db_engine()) as db:
        profile = db.scalar(select(Profile).where(Profile.account_id == account_id))
        assert profile is not None
        profile.is_verified = True
        db.commit()

    both = client.get("/api/v1/me/profile", headers=headers)
    assert both.status_code == 200
    assert both.json()["isVerified"] is True
    assert both.json()["isPlus"] is True

    with Session(get_db_engine()) as db:
        account = db.get(Account, account_id)
        assert account is not None
        account.subscription_effective_at = datetime.now(UTC) - timedelta(days=2)
        account.subscription_expires_at = datetime.now(UTC) - timedelta(days=1)
        db.commit()
    expired = client.get("/api/v1/me/profile", headers=headers)
    assert expired.status_code == 200
    assert expired.json()["isVerified"] is True
    assert expired.json()["isPlus"] is False


def test_avatar_upload_read_replace_and_delete_are_persistent(profile_api) -> None:
    client, delivery = profile_api
    account_id, headers = _create_user(client, delivery, "avatar-owner@example.com")
    assert client.put(
        "/api/v1/me/avatar",
        headers={**headers, "Content-Type": "image/png"},
        content=_image_bytes(),
    ).status_code == 404

    created = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={"displayName": "Avatar Owner", "username": "avatar_owner"},
    )
    assert created.status_code == 200
    png = _image_bytes()
    uploaded = client.put(
        "/api/v1/me/avatar",
        headers={**headers, "Content-Type": "image/png"},
        content=png,
    )
    assert uploaded.status_code == 200
    avatar_url = f"/api/v1/profiles/{account_id}/avatar"
    assert uploaded.json() == {"avatarUrl": avatar_url}
    profile = client.get("/api/v1/me/profile", headers=headers)
    assert profile.status_code == 200
    assert profile.json()["avatarUrl"] == avatar_url

    with Session(get_db_engine()) as db:
        avatar = db.get(ProfileAvatar, account_id)
        assert avatar is not None
        assert avatar.content_type == "image/png"
        assert avatar.image_data == png

    image_response = client.get(avatar_url, headers=headers)
    assert image_response.status_code == 200
    assert image_response.content == png
    assert image_response.headers["content-type"] == "image/png"
    assert image_response.headers["cache-control"] == "private, no-store"
    assert image_response.headers["x-content-type-options"] == "nosniff"

    webp = _image_bytes("WEBP")
    replaced = client.put(
        "/api/v1/me/avatar",
        headers={**headers, "Content-Type": "image/webp"},
        content=webp,
    )
    assert replaced.status_code == 200
    assert client.get(avatar_url, headers=headers).content == webp
    with Session(get_db_engine()) as db:
        avatar = db.get(ProfileAvatar, account_id)
        assert avatar is not None
        assert avatar.content_type == "image/webp"
        assert avatar.image_data == webp

    assert client.delete("/api/v1/me/avatar", headers=headers).status_code == 204
    assert client.delete("/api/v1/me/avatar", headers=headers).status_code == 204
    assert client.get(avatar_url, headers=headers).status_code == 404
    assert client.get("/api/v1/me/profile", headers=headers).json()["avatarUrl"] is None
    with Session(get_db_engine()) as db:
        assert db.get(ProfileAvatar, account_id) is None


@pytest.mark.parametrize(
    ("content_type", "content", "expected_status", "expected_code"),
    [
        ("image/gif", b"GIF89a", 415, "UNSUPPORTED_MEDIA_TYPE"),
        ("image/png", b"not an image", 415, "INVALID_AVATAR"),
        ("image/jpeg", _image_bytes("PNG"), 415, "INVALID_AVATAR"),
        ("image/png", b"x" * (MAX_AVATAR_BYTES + 1), 413, "AVATAR_TOO_LARGE"),
    ],
)
def test_avatar_upload_rejects_invalid_mime_content_and_size(
    profile_api,
    content_type: str,
    content: bytes,
    expected_status: int,
    expected_code: str,
) -> None:
    client, delivery = profile_api
    _account_id, headers = _create_user(
        client, delivery, f"avatar-validation-{expected_status}@example.com"
    )
    created = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={"displayName": "Avatar User", "username": f"avatar_user_{expected_status}"},
    )
    assert created.status_code == 200
    response = client.put(
        "/api/v1/me/avatar",
        headers={**headers, "Content-Type": content_type},
        content=content,
    )
    assert response.status_code == expected_status
    assert response.json()["error"]["code"] == expected_code


@pytest.mark.parametrize(
    ("privacy", "friend_can_read", "stranger_can_read"),
    [
        ("public", True, True),
        ("friends", True, False),
        ("private", False, False),
    ],
)
def test_avatar_reads_follow_profile_privacy(
    profile_api,
    privacy: str,
    friend_can_read: bool,
    stranger_can_read: bool,
) -> None:
    client, delivery = profile_api
    owner_id, owner_headers = _create_user(
        client, delivery, f"avatar-privacy-owner-{privacy}@example.com"
    )
    _friend_id, friend_headers = _create_user(
        client, delivery, f"avatar-privacy-friend-{privacy}@example.com"
    )
    _stranger_id, stranger_headers = _create_user(
        client, delivery, f"avatar-privacy-stranger-{privacy}@example.com"
    )
    owner_profile = client.patch(
        "/api/v1/me/profile",
        headers=owner_headers,
        json={"displayName": "Privacy Owner", "username": f"privacy_owner_{privacy}"},
    )
    assert owner_profile.status_code == 200
    assert client.patch(
        "/api/v1/me/privacy",
        headers=owner_headers,
        json={"privacy": privacy},
    ).status_code == 200

    request = client.post(
        "/api/v1/friend-requests",
        headers=friend_headers,
        json={"targetAccountId": owner_id},
    )
    assert request.status_code == 201
    assert client.post(
        f"/api/v1/friend-requests/{request.json()['id']}/accept",
        headers=owner_headers,
    ).status_code == 200

    upload = client.put(
        "/api/v1/me/avatar",
        headers={**owner_headers, "Content-Type": "image/jpeg"},
        content=_image_bytes("JPEG"),
    )
    assert upload.status_code == 200
    avatar_url = f"/api/v1/profiles/{owner_id}/avatar"
    assert client.get(avatar_url, headers=owner_headers).status_code == 200
    assert (
        client.get(avatar_url, headers=friend_headers).status_code
        == (200 if friend_can_read else 404)
    )
    assert (
        client.get(avatar_url, headers=stranger_headers).status_code
        == (200 if stranger_can_read else 404)
    )
    friend_profile = client.get(
        f"/api/v1/profiles/{owner_id}",
        headers=friend_headers,
    )
    stranger_profile = client.get(
        f"/api/v1/profiles/{owner_id}",
        headers=stranger_headers,
    )
    assert friend_profile.json()["avatarUrl"] == (
        avatar_url if friend_can_read else None
    )
    assert stranger_profile.json()["avatarUrl"] == (
        avatar_url if stranger_can_read else None
    )


def test_avatar_routes_require_authentication_and_openapi_declares_upload(
    profile_api,
) -> None:
    client, _delivery = profile_api
    assert client.put(
        "/api/v1/me/avatar",
        headers={"Content-Type": "image/png"},
        content=_image_bytes(),
    ).status_code == 401
    assert client.delete("/api/v1/me/avatar").status_code == 401
    assert client.get(
        "/api/v1/profiles/00000000-0000-0000-0000-000000000001/avatar"
    ).status_code == 401
    schema = client.get("/openapi.json").json()
    assert "/api/v1/me/avatar" in schema["paths"]
    assert "/api/v1/profiles/{account_id}/avatar" in schema["paths"]
    assert set(schema["paths"]["/api/v1/me/avatar"]["put"]["requestBody"]["content"]) == {
        "image/jpeg",
        "image/png",
        "image/webp",
    }


def test_profile_routes_are_authenticated_and_openapi_documents_profile_search(
    profile_api,
) -> None:
    client, delivery = profile_api
    assert client.get("/api/v1/me/profile").status_code == 401
    assert client.post(
        "/api/v1/friend-requests",
        json={"targetAccountId": "00000000-0000-0000-0000-000000000001"},
    ).status_code == 401
    _account_id, headers = _create_user(client, delivery, "relationship@example.com")
    unknown_relationship = client.get(
        "/api/v1/friends/00000000-0000-0000-0000-000000000001/relationship",
        headers=headers,
    )
    assert unknown_relationship.status_code == 200
    assert unknown_relationship.json()["status"] == "none"

    schema = client.get("/openapi.json").json()
    assert "/api/v1/me/profile" in schema["paths"]
    assert "/api/v1/profiles/{account_id}" in schema["paths"]
    assert "/api/v1/profiles" in schema["paths"]
    search_operation = schema["paths"]["/api/v1/profiles"]["get"]
    assert search_operation["security"] == [{"BearerAuth": []}]
    search_parameters = {
        parameter["name"]: parameter for parameter in search_operation["parameters"]
    }
    assert search_parameters["q"]["required"] is True
    assert search_parameters["q"]["schema"]["minLength"] == 2
    assert search_parameters["q"]["schema"]["maxLength"] == 100
    assert search_parameters["limit"]["schema"]["minimum"] == 1
    assert search_parameters["limit"]["schema"]["maximum"] == 50
    assert "/api/v1/me/avatar" in schema["paths"]
    assert "/api/v1/friend-requests/{request_id}/accept" in schema["paths"]
    assert "/api/v1/friends" in schema["paths"]
    assert "/api/v1/profiles" in schema["paths"]
    assert "avatarUrl" in schema["components"]["schemas"]["ProfileResponse"]["properties"]
    username_schema = next(
        option
        for option in schema["components"]["schemas"]["ProfileUpdate"]["properties"][
            "username"
        ]["anyOf"]
        if option.get("type") == "string"
    )
    assert username_schema["pattern"] == r"^[A-Za-z0-9_]{3,30}$"
    genre_schema = schema["components"]["schemas"]["MusicPreferencesUpdate"]["properties"][
        "preferredGenres"
    ]
    assert genre_schema["maxItems"] == 20
    assert genre_schema["items"]["minLength"] == 1
    assert genre_schema["items"]["maxLength"] == 50


def test_profile_search_is_authenticated_bounded_and_privacy_filtered(profile_api) -> None:
    client, delivery = profile_api
    public_id, public_headers = _create_user(
        client, delivery, "search-public@example.com"
    )
    friends_id, friends_headers = _create_user(
        client, delivery, "search-friends@example.com"
    )
    private_id, private_headers = _create_user(
        client, delivery, "search-private@example.com"
    )
    _friend_id, friend_headers = _create_user(
        client, delivery, "search-friend@example.com"
    )
    stranger_id, stranger_headers = _create_user(
        client, delivery, "search-stranger@example.com"
    )

    for headers, username, privacy in (
        (public_headers, "loud_public", "public"),
        (friends_headers, "loud_friends", "friends"),
        (private_headers, "loud_private", "private"),
    ):
        created = client.patch(
            "/api/v1/me/profile",
            headers=headers,
            json={
                "displayName": "Loud Musician",
                "username": username,
                "bio": f"bio for {username}",
            },
        )
        assert created.status_code == 200
        assert created.json()["privacy"] == "public"
        changed = client.patch(
            "/api/v1/me/privacy",
            headers=headers,
            json={"privacy": privacy},
        )
        assert changed.status_code == 200

    request = client.post(
        "/api/v1/friend-requests",
        headers=friend_headers,
        json={"targetAccountId": friends_id},
    )
    assert request.status_code == 201
    accepted = client.post(
        f"/api/v1/friend-requests/{request.json()['id']}/accept",
        headers=friends_headers,
    )
    assert accepted.status_code == 200

    display_name_page = client.get(
        "/api/v1/profiles",
        headers=stranger_headers,
        params={"q": "LOUD MUSICIAN", "limit": 1},
    )
    assert display_name_page.status_code == 200, display_name_page.text
    first_page = display_name_page.json()
    assert len(first_page["items"]) == 1
    assert first_page["items"][0]["displayName"] == "Loud Musician"
    assert first_page["nextCursor"] is not None
    assert "totalCount" not in first_page
    assert "count" not in first_page

    second_page = client.get(
        "/api/v1/profiles",
        headers=stranger_headers,
        params={
            "q": "loud musician",
            "limit": 1,
            "cursor": first_page["nextCursor"],
        },
    )
    assert second_page.status_code == 200, second_page.text
    assert second_page.json()["items"][0]["accountId"] != first_page["items"][0][
        "accountId"
    ]

    stranger_results = client.get(
        "/api/v1/profiles",
        headers=stranger_headers,
        params={"q": "loud_", "limit": 10},
    )
    assert stranger_results.status_code == 200
    results_by_username = {
        profile["username"]: profile for profile in stranger_results.json()["items"]
    }
    assert set(results_by_username) == {
        "loud_public",
        "loud_friends",
        "loud_private",
    }
    for result in results_by_username.values():
        assert "email" not in result
        assert "emailVerified" not in result
    assert "bio" in results_by_username["loud_public"]
    assert "bio" not in results_by_username["loud_friends"]
    assert "bio" not in results_by_username["loud_private"]
    assert "location" not in results_by_username["loud_friends"]
    assert "preferredGenres" not in results_by_username["loud_friends"]

    friend_results = client.get(
        "/api/v1/profiles",
        headers=friend_headers,
        params={"q": "loud_friends"},
    )
    assert friend_results.status_code == 200
    assert friend_results.json()["items"][0]["accountId"] == friends_id
    assert friend_results.json()["items"][0]["bio"] == "bio for loud_friends"

    username_results = client.get(
        "/api/v1/profiles",
        headers=stranger_headers,
        params={"q": "LOUD_PUBLIC"},
    )
    assert username_results.status_code == 200
    assert username_results.json()["items"][0]["accountId"] == public_id
    assert username_results.json()["items"][0]["username"] == "loud_public"
    assert username_results.json()["items"][0]["permissions"]["canRequestFriendship"]
    assert client.get("/api/v1/profiles", params={"q": "loud"}).status_code == 401
    assert client.get(
        "/api/v1/profiles",
        headers=stranger_headers,
        params={"q": "x"},
    ).status_code == 422
    assert client.get(
        "/api/v1/profiles",
        headers=stranger_headers,
        params={"q": "   "},
    ).status_code == 422
    assert private_id != stranger_id
