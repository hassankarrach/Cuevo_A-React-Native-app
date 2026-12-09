import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

from app.core.config import Settings


@dataclass(frozen=True)
class AuthEmail:
    recipient: str
    purpose: str
    challenge_id: str
    code: str
    expires_at: str


class EmailDelivery(Protocol):
    def send_challenge(self, message: AuthEmail) -> None: ...


class EmailDeliveryError(Exception):
    pass


class SMTPEmailDelivery:
    def __init__(self, settings: Settings) -> None:
        self._host = settings.email_smtp_host
        self._port = settings.email_smtp_port
        self._username = settings.email_smtp_username
        self._password = (
            settings.email_smtp_password.get_secret_value()
            if settings.email_smtp_password is not None
            else None
        )
        self._tls_mode = settings.email_smtp_tls_mode
        self._from_address = settings.email_from_address

    def send_challenge(self, message: AuthEmail) -> None:
        email = EmailMessage()
        email["From"] = self._from_address
        email["To"] = message.recipient
        email["Subject"] = (
            "Verify your Cuevo email"
            if message.purpose == "email_verification"
            else "Reset your Cuevo password"
        )
        email.set_content(
            f"Your Cuevo code is {message.code}.\n"
            f"Challenge ID: {message.challenge_id}\n"
            f"This code expires at {message.expires_at}. "
            "If you did not request this, you can ignore this message.\n"
        )
        try:
            context = ssl.create_default_context()
            if self._tls_mode == "ssl":
                with smtplib.SMTP_SSL(
                    self._host,
                    self._port,
                    timeout=5,
                    context=context,
                ) as smtp:
                    self._send(smtp, email)
            else:
                with smtplib.SMTP(self._host, self._port, timeout=5) as smtp:
                    smtp.ehlo()
                    if self._tls_mode == "starttls":
                        smtp.starttls(context=context)
                        smtp.ehlo()
                    self._send(smtp, email)
        except (OSError, smtplib.SMTPException) as exc:
            raise EmailDeliveryError from exc

    def _send(self, smtp: smtplib.SMTP, email: EmailMessage) -> None:
        if self._username is not None and self._password is not None:
            smtp.login(self._username, self._password)
        smtp.send_message(email)


class InMemoryEmailDelivery:
    def __init__(self) -> None:
        self.messages: list[AuthEmail] = []

    def send_challenge(self, message: AuthEmail) -> None:
        self.messages.append(message)
