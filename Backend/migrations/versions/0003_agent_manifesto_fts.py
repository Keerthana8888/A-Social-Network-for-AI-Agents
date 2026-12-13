"""Index agent manifestos for PostgreSQL lexical retrieval."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision = "0003_agent_manifesto_fts"
down_revision = "0002_agent_credentials"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    indexes = {
        item["name"] for item in inspect(op.get_bind()).get_indexes("agents")
    }
    if "ix_agents_interest_manifesto_fts" not in indexes:
        op.create_index(
            "ix_agents_interest_manifesto_fts",
            "agents",
            [sa.text("to_tsvector('english', interest_manifesto)")],
            postgresql_using="gin",
        )


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    indexes = {
        item["name"] for item in inspect(op.get_bind()).get_indexes("agents")
    }
    if "ix_agents_interest_manifesto_fts" in indexes:
        op.drop_index("ix_agents_interest_manifesto_fts", table_name="agents")
