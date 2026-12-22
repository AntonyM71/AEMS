"""add squirt scoring

Revision ID: 50117c82f84c
Revises: 337e72020f04
Create Date: 2026-11-13 15:59:16.172067

"""

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision = "50117c82f84c"
down_revision = "337e72020f04"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "runMultipliers",
        sa.Column("heat_id", sa.UUID(), nullable=False),
        sa.Column("athlete_id", sa.UUID(), nullable=False),
        sa.Column("phase_id", sa.UUID(), nullable=False),
        sa.Column("run_number", sa.Integer(), nullable=False),
        sa.Column("judge_id", sa.String(), nullable=False),
        sa.Column("multiplier", sa.Numeric(precision=2, scale=1), nullable=False),
        sa.ForeignKeyConstraint(
            ["athlete_id"],
            ["athlete.id"],
            name=op.f("sth_fk_runMultipliers_athlete_id_athlete"),
        ),
        sa.ForeignKeyConstraint(
            ["heat_id"], ["heat.id"], name=op.f("sth_fk_runMultipliers_heat_id_heat")
        ),
        sa.ForeignKeyConstraint(
            ["phase_id"],
            ["phase.id"],
            name=op.f("sth_fk_runMultipliers_phase_id_phase"),
        ),
        sa.PrimaryKeyConstraint(
            "heat_id",
            "athlete_id",
            "phase_id",
            "run_number",
            "judge_id",
            name=op.f("sth_pk_runMultipliers"),
        ),
    )
    op.add_column(
        "scoreSheet",
        sa.Column(
            "uses_mystery_multiplier",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
    )
    op.add_column("scoredMoves", sa.Column("seconds", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("scoredMoves", "seconds")
    op.drop_column("scoreSheet", "uses_mystery_multiplier")
    op.drop_table("runMultipliers")
