"""add auth: users table and website.user_id

Revision ID: 9d4e5f6a7b8c
Revises: 7b2c3d4e5f6a
Create Date: 2026-05-12

Creates:
  - users table (id, email, password_hash, company_name, created_at)
  - websites.user_id (FK → users.id, nullable)
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "9d4e5f6a7b8c"
down_revision = "7b2c3d4e5f6a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = inspector.get_table_names()

    # --- users table ---
    if "users" not in existing_tables:
        op.create_table(
            "users",
            sa.Column("id", UUID(as_uuid=True), primary_key=True),
            sa.Column("email", sa.String(256), nullable=False),
            sa.Column("password_hash", sa.String(256), nullable=False),
            sa.Column("company_name", sa.String(256), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                server_default=sa.text("now()"),
                nullable=False,
            ),
        )
        op.create_index("ix_users_email", "users", ["email"], unique=True)

    # --- websites.user_id ---
    existing_website_cols = {c["name"] for c in inspector.get_columns("websites")}
    if "user_id" not in existing_website_cols:
        op.add_column(
            "websites",
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        )
        op.create_index("ix_websites_user_id", "websites", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_websites_user_id", table_name="websites")
    op.drop_column("websites", "user_id")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
