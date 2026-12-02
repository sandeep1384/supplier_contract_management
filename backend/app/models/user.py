from sqlalchemy import BigInteger, Boolean, ForeignKey, Text, false
from sqlalchemy.dialects.postgresql import CITEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models.enums import Role, pg_enum


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(CITEXT, unique=True)
    role: Mapped[Role] = mapped_column(pg_enum(Role, "user_role"))
    division: Mapped[str | None] = mapped_column(Text)
    manager_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    delegate_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    out_of_office: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())

    manager: Mapped["User | None"] = relationship(remote_side=[id], foreign_keys=[manager_id])
    delegate: Mapped["User | None"] = relationship(remote_side=[id], foreign_keys=[delegate_id])

    @property
    def active_delegate(self) -> "User | None":
        """The delegate only stands in while the user is out of office (REN-09)."""
        return self.delegate if self.out_of_office else None
