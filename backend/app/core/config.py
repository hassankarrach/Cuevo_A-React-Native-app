from ipaddress import ip_address
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

from app.core.origins import parse_origin_allowlist


BACKEND_DIR = Path(__file__).resolve().parents[2]

AUTH_RATE_LIMIT_FIELDS = {
    "register-ip-hour": "auth_rate_limit_register_ip_hour",
    "login-email-15m": "auth_rate_limit_login_email_15m",
    "login-ip-15m": "auth_rate_limit_login_ip_15m",
    "verify-email-15m": "auth_rate_limit_verify_email_15m",
    "verify-ip-15m": "auth_rate_limit_verify_ip_15m",
    "resend-email-30s": "auth_rate_limit_resend_email_30s",
    "resend-email-hour": "auth_rate_limit_resend_email_hour",
    "refresh-token-15m": "auth_rate_limit_refresh_token_15m",
    "refresh-ip-15m": "auth_rate_limit_refresh_ip_15m",
    "reset-request-email-30s": "auth_rate_limit_reset_request_email_30s",
    "reset-request-email-hour": "auth_rate_limit_reset_request_email_hour",
    "reset-request-ip-hour": "auth_rate_limit_reset_request_ip_hour",
    "reset-confirm-email-hour": "auth_rate_limit_reset_confirm_email_hour",
    "reset-confirm-ip-hour": "auth_rate_limit_reset_confirm_ip_hour",
    "password-change-account-15m": "auth_rate_limit_password_change_account_15m",
    "password-change-ip-15m": "auth_rate_limit_password_change_ip_15m",
    "google-signin-ip-15m": "auth_rate_limit_google_signin_ip_15m",
    "google-link-account-15m": "auth_rate_limit_google_link_account_15m",
    "google-link-ip-15m": "auth_rate_limit_google_link_ip_15m",
    "google-unlink-account-15m": "auth_rate_limit_google_unlink_account_15m",
    "google-unlink-ip-15m": "auth_rate_limit_google_unlink_ip_15m",
    "client-action-account-minute": "client_action_rate_limit_account_minute",
    "client-action-ip-minute": "client_action_rate_limit_ip_minute",
}


class Settings(BaseSettings):
    environment: Literal["development", "test", "production"] = "development"
    database_url: str = Field(min_length=1)
    test_database_url: str | None = None
    auth_secret_key: SecretStr = Field(min_length=32)
    email_smtp_host: str = "127.0.0.1"
    email_smtp_port: int = Field(default=1025, ge=1, le=65535)
    email_smtp_username: str | None = None
    email_smtp_password: SecretStr | None = None
    email_smtp_tls_mode: Literal["none", "starttls", "ssl"] = "none"
    email_from_address: str = "no-reply@cuevo.local"
    google_ios_client_id: str | None = None
    google_server_client_id: str | None = None
    http_allowed_origins: str = ""
    websocket_allowed_origins: str = ""
    auth_rate_limit_register_ip_hour: int = Field(default=5, ge=1, le=1000)
    auth_rate_limit_login_email_15m: int = Field(default=5, ge=1, le=1000)
    auth_rate_limit_login_ip_15m: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_verify_email_15m: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_verify_ip_15m: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_resend_email_30s: int = Field(default=1, ge=1, le=1000)
    auth_rate_limit_resend_email_hour: int = Field(default=5, ge=1, le=1000)
    auth_rate_limit_refresh_token_15m: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_refresh_ip_15m: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_reset_request_email_30s: int = Field(default=1, ge=1, le=1000)
    auth_rate_limit_reset_request_email_hour: int = Field(default=3, ge=1, le=1000)
    auth_rate_limit_reset_request_ip_hour: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_reset_confirm_email_hour: int = Field(default=5, ge=1, le=1000)
    auth_rate_limit_reset_confirm_ip_hour: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_password_change_account_15m: int = Field(
        default=5, ge=1, le=1000
    )
    auth_rate_limit_password_change_ip_15m: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_google_signin_ip_15m: int = Field(default=20, ge=1, le=1000)
    auth_rate_limit_google_link_account_15m: int = Field(default=5, ge=1, le=1000)
    auth_rate_limit_google_link_ip_15m: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_google_unlink_account_15m: int = Field(default=5, ge=1, le=1000)
    auth_rate_limit_google_unlink_ip_15m: int = Field(default=10, ge=1, le=1000)
    client_action_rate_limit_account_minute: int = Field(default=120, ge=1, le=1000)
    client_action_rate_limit_ip_minute: int = Field(default=1200, ge=1, le=10000)

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        hide_input_in_errors=True,
    )

    @field_validator("database_url", "test_database_url")
    @classmethod
    def validate_database_url(cls, value: str | None) -> str | None:
        if value is None:
            return value
        if value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        if not value:
            raise ValueError("DATABASE_URL and TEST_DATABASE_URL must be PostgreSQL URLs")
        if not value.startswith("postgresql+psycopg://"):
            raise ValueError("DATABASE_URL and TEST_DATABASE_URL must be PostgreSQL URLs")
        return value

    @field_validator("email_smtp_host")
    @classmethod
    def normalize_email_smtp_host(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("EMAIL_SMTP_HOST must not be empty")
        return normalized

    @field_validator("google_ios_client_id", "google_server_client_id")
    @classmethod
    def normalize_optional_google_client_id(cls, value: str | None) -> str | None:
        if value is None:
            return value
        normalized = value.strip()
        return normalized or None

    @field_validator("email_smtp_username")
    @classmethod
    def normalize_email_smtp_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @field_validator("http_allowed_origins", "websocket_allowed_origins")
    @classmethod
    def validate_origin_allowlist(cls, value: str) -> str:
        try:
            return ",".join(parse_origin_allowlist(value))
        except ValueError as exc:
            raise ValueError(
                "HTTP and WebSocket origin allowlists must contain exact HTTP(S) origins."
            ) from exc

    @model_validator(mode="after")
    def require_isolated_test_database(self) -> "Settings":
        if bool(self.email_smtp_username) != (self.email_smtp_password is not None):
            raise ValueError(
                "EMAIL_SMTP_USERNAME and EMAIL_SMTP_PASSWORD must be configured together"
            )
        if self.environment == "production":
            changed_limits = [
                name
                for name, field_name in AUTH_RATE_LIMIT_FIELDS.items()
                if getattr(self, field_name)
                != type(self).model_fields[field_name].default
            ]
            if changed_limits:
                raise ValueError(
                    "Authentication and client-action rate limits cannot be overridden in production"
                )
            try:
                host_is_loopback = ip_address(self.email_smtp_host).is_loopback
            except ValueError:
                host_is_loopback = self.email_smtp_host.lower() in {
                    "localhost",
                    "localhost.",
                }
            if (
                host_is_loopback
                or self.email_smtp_tls_mode == "none"
                or not self.email_smtp_username
                or self.email_smtp_password is None
                or not self.email_smtp_password.get_secret_value().strip()
            ):
                raise ValueError(
                    "Production email delivery requires a remote SMTP host, TLS, and credentials"
                )
            from_domain = self.email_from_address.rpartition("@")[2].lower()
            if (
                not from_domain
                or "." not in from_domain
                or from_domain.endswith((".local", ".test", ".invalid"))
            ):
                raise ValueError(
                    "Production EMAIL_FROM_ADDRESS must use a verified public domain"
                )
            return self
        if self.environment != "test":
            return self
        if self.test_database_url is None:
            raise ValueError("TEST_DATABASE_URL is required when ENVIRONMENT=test")

        application_url = make_url(self.database_url)
        test_url = make_url(self.test_database_url)
        application_target = (
            (application_url.host or "").lower(),
            application_url.port or 5432,
            application_url.database,
        )
        test_target = (
            (test_url.host or "").lower(),
            test_url.port or 5432,
            test_url.database,
        )
        if application_target == test_target:
            raise ValueError("TEST_DATABASE_URL must target a separate database")
        return self

    def auth_rate_limit(self, name: str) -> int:
        try:
            field_name = AUTH_RATE_LIMIT_FIELDS[name]
        except KeyError as exc:
            raise ValueError(f"Unknown authentication rate limit: {name}") from exc
        return getattr(self, field_name)


def get_settings() -> Settings:
    return Settings()
