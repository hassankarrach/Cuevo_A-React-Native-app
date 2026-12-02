from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SubscriptionPlan(Base):
    __tablename__ = "subscription_plans"
    __table_args__ = (
        CheckConstraint(
            "billing_mode = 'demonstration'",
            name="ck_subscription_plans_billing_mode",
        ),
        CheckConstraint(
            "demo_duration_days IS NULL OR demo_duration_days > 0",
            name="ck_subscription_plans_demo_duration",
        ),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(48), nullable=False)
    description: Mapped[str] = mapped_column(String(240), nullable=False)
    billing_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, default="demonstration"
    )
    capabilities: Mapped[dict[str, bool]] = mapped_column(JSON, nullable=False)
    limits: Mapped[dict[str, int]] = mapped_column(
        JSON, nullable=False, default=dict, server_default=text("'{}'")
    )
    demo_duration_days: Mapped[int | None] = mapped_column(Integer)
    available: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )


class PlanChangeOperation(Base):
    __tablename__ = "plan_change_operations"
    __table_args__ = (
        UniqueConstraint(
            "account_id",
            "operation_id",
            name="uq_plan_change_operations_account_operation",
        ),
        CheckConstraint(
            "result_expires_at IS NULL OR result_expires_at > result_effective_at",
            name="ck_plan_change_operations_expiry",
        ),
    )

    id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid4
    )
    account_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    operation_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    request_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    result_plan_id: Mapped[str] = mapped_column(String(32), nullable=False)
    result_effective_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    result_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    result_changed: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
