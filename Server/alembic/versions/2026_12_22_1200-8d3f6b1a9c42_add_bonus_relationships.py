"""Add bonus relationships

Revision ID: 8d3f6b1a9c42
Revises: 5c1e0a7d2b9f
Create Date: 2026-12-22 12:00:00.000000

"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision = "8d3f6b1a9c42"
down_revision = "5c1e0a7d2b9f"
branch_labels = None
depends_on = None

# Existing scoresheets predate relationships and seeding skips them, so give the
# ICF pairs to every scoresheet that has both bonus names.
BACKFILL = (
    ("includes", "Huge", "Air"),
    ("excludes", "Clean", "SuperClean"),
)


def upgrade() -> None:
    op.create_table(
        "bonusRelationships",
        sa.Column("sheet_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("bonus_name", sa.String(), nullable=False),
        sa.Column("related_bonus_name", sa.String(), nullable=False),
        sa.ForeignKeyConstraint(
            ["sheet_id"],
            ["scoreSheet.id"],
            name="sth_fk_bonusRelationships_sheet_id_scoreSheet",
        ),
        sa.PrimaryKeyConstraint(
            "sheet_id",
            "kind",
            "bonus_name",
            "related_bonus_name",
            name="sth_pk_bonusRelationships",
        ),
    )
    for kind, bonus_name, related_bonus_name in BACKFILL:
        op.execute(
            sa.text(
                """
                INSERT INTO "bonusRelationships"
                    (sheet_id, kind, bonus_name, related_bonus_name)
                SELECT DISTINCT a.sheet_id, :kind, :bonus_name, :related_bonus_name
                FROM "availableBonuses" a
                JOIN "availableBonuses" b ON b.sheet_id = a.sheet_id
                WHERE a.name = :bonus_name AND b.name = :related_bonus_name
                """
            ).bindparams(
                kind=kind,
                bonus_name=bonus_name,
                related_bonus_name=related_bonus_name,
            )
        )


def downgrade() -> None:
    op.drop_table("bonusRelationships")
