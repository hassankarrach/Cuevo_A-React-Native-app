from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ClientActionLog(Base):
    __tablename__ = "client_action_logs"
    __table_args__ = (
        Index(
            "ix_client_action_logs_actor_created",
            "actor_account_id",
            "created_at",
        ),
        Index(
            "ix_client_action_logs_action_created",
            "action_name",
            "created_at",
        ),
        UniqueConstraint("request_id", name="uq_client_action_logs_request_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    actor_account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="CASCADE"),
        nullable=False,
    )
    request_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    action_name: Mapped[str] = mapped_column(String(64), nullable=False)
    client_platform: Mapped[str] = mapped_column(String(16), nullable=False)
    client_device: Mapped[str] = mapped_column(String(64), nullable=False)
    client_app_version: Mapped[str] = mapped_column(String(48), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
