"""Add per-agent API credentials."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision = "0002_agent_credentials"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "agent_credentials" in inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "agent_credentials",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("agent_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["agent_id"], ["agents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_agent_credentials_agent_id",
        "agent_credentials",
        ["agent_id"],
        unique=True,
    )
    op.create_index(
        "ix_agent_credentials_key_hash",
        "agent_credentials",
        ["key_hash"],
        unique=True,
    )


def downgrade() -> None:
    if "agent_credentials" not in inspect(op.get_bind()).get_table_names():
        return
    op.drop_index("ix_agent_credentials_key_hash", table_name="agent_credentials")
    op.drop_index("ix_agent_credentials_agent_id", table_name="agent_credentials")
    op.drop_table("agent_credentials")
