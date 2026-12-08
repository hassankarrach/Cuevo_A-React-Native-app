from datetime import datetime
from uuid import UUID

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AccountStreamCursor(Base):
    __tablename__ = "account_stream_cursors"
    __table_args__ = (CheckConstraint("cursor >= 0", name="ck_account_stream_cursors_cursor"),)

    account_id: Mapped[UUID] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True
    )
    cursor: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))


class AccountStreamEvent(Base):
    __tablename__ = "account_stream_events"
    __table_args__ = (
        CheckConstraint(
            "stream IN ('notifications', 'playlists', 'rooms')",
            name="ck_account_stream_events_stream",
        ),
        Index("ix_account_stream_events_account_cursor", "account_id", "cursor"),
    )

    account_id: Mapped[UUID] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True
    )
    cursor: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    stream: Mapped[str] = mapped_column(String(24), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
