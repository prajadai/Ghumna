"""Hold signups until the mailbox owner verifies their code."""
from alembic import op
import sqlalchemy as sa

revision = "d37fc58b7092"
down_revision = "c353f7575299"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("pending_registrations",
        sa.Column("email", sa.String(254), primary_key=True),
        sa.Column("challenge", sa.String(64), unique=True, nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("password", sa.String(), nullable=False),
        sa.Column("expires", sa.Integer(), nullable=False))
    op.create_index("ix_pending_registrations_expires", "pending_registrations", ["expires"])

def downgrade():
    op.drop_table("pending_registrations")
