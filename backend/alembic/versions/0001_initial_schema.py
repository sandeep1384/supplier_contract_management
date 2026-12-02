"""Initial schema: contract register, renewal alerts, tasks, decisions, outbox and audit log.

Revision ID: 0001
Revises: 
Create Date: 2026-12-02 23:36:15.187916
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0001'
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


AUDIT_TRIGGER_FN = """
CREATE FUNCTION audit_log_reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_log is append-only: % is not allowed', TG_OP;
END;
$$;
"""

AUDIT_TRIGGER = """
CREATE TRIGGER audit_log_append_only
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION audit_log_reject_change();
"""

ENUM_TYPES = ("renewal_decision_type", "alert_status", "task_status", "contract_status", "contract_tier", "user_role")


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS citext")
    op.create_table('app_settings',
    sa.Column('key', sa.Text(), nullable=False),
    sa.Column('value', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.PrimaryKeyConstraint('key', name=op.f('pk_app_settings'))
    )
    op.create_table('import_issues',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('batch_id', sa.UUID(), nullable=False),
    sa.Column('row_no', sa.Integer(), nullable=False),
    sa.Column('raw_row', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('problems', postgresql.ARRAY(sa.Text()), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_import_issues'))
    )
    op.create_index(op.f('ix_import_issues_batch_id'), 'import_issues', ['batch_id'], unique=False)
    op.create_table('suppliers',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('erp_supplier_id', sa.Text(), nullable=False),
    sa.Column('name', sa.Text(), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_suppliers')),
    sa.UniqueConstraint('erp_supplier_id', name=op.f('uq_suppliers_erp_supplier_id'))
    )
    op.create_index(op.f('ix_suppliers_name'), 'suppliers', ['name'], unique=False)
    op.create_table('users',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('name', sa.Text(), nullable=False),
    sa.Column('email', postgresql.CITEXT(), nullable=False),
    sa.Column('role', sa.Enum('procurement', 'owner', 'manager', 'leadership', name='user_role'), nullable=False),
    sa.Column('division', sa.Text(), nullable=True),
    sa.Column('manager_id', sa.BigInteger(), nullable=True),
    sa.Column('delegate_id', sa.BigInteger(), nullable=True),
    sa.Column('out_of_office', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.ForeignKeyConstraint(['delegate_id'], ['users.id'], name=op.f('fk_users_delegate_id_users')),
    sa.ForeignKeyConstraint(['manager_id'], ['users.id'], name=op.f('fk_users_manager_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_users')),
    sa.UniqueConstraint('email', name=op.f('uq_users_email'))
    )
    op.create_table('contracts',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('contract_ref', sa.Text(), nullable=False),
    sa.Column('title', sa.Text(), nullable=False),
    sa.Column('supplier_id', sa.BigInteger(), nullable=False),
    sa.Column('owner_id', sa.BigInteger(), nullable=False),
    sa.Column('division', sa.Text(), nullable=False),
    sa.Column('start_date', sa.Date(), nullable=False),
    sa.Column('end_date', sa.Date(), nullable=False),
    sa.Column('notice_days', sa.Integer(), nullable=False),
    sa.Column('notice_deadline', sa.Date(), sa.Computed('end_date - notice_days', persisted=True), nullable=False),
    sa.Column('auto_renew', sa.Boolean(), nullable=False),
    sa.Column('value', sa.Numeric(precision=14, scale=2), nullable=False),
    sa.Column('tier', sa.Enum('standard', 'high', name='contract_tier'), nullable=False),
    sa.Column('review_lead_days', sa.Integer(), nullable=True),
    sa.Column('confidential', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('status', sa.Enum('active', 'closed', name='contract_status'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("(tier = 'high' AND review_lead_days BETWEEN 120 AND 180) OR (tier = 'standard' AND review_lead_days IS NULL)", name=op.f('ck_contracts_review_lead_by_tier')),
    sa.CheckConstraint('end_date > start_date', name=op.f('ck_contracts_end_after_start')),
    sa.CheckConstraint('notice_days BETWEEN 0 AND 365', name=op.f('ck_contracts_notice_days_range')),
    sa.CheckConstraint('value >= 0', name=op.f('ck_contracts_value_not_negative')),
    sa.ForeignKeyConstraint(['owner_id'], ['users.id'], name=op.f('fk_contracts_owner_id_users')),
    sa.ForeignKeyConstraint(['supplier_id'], ['suppliers.id'], name=op.f('fk_contracts_supplier_id_suppliers')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_contracts')),
    sa.UniqueConstraint('contract_ref', name=op.f('uq_contracts_contract_ref'))
    )
    op.create_index(op.f('ix_contracts_division'), 'contracts', ['division'], unique=False)
    op.create_index(op.f('ix_contracts_end_date'), 'contracts', ['end_date'], unique=False)
    op.create_index(op.f('ix_contracts_notice_deadline'), 'contracts', ['notice_deadline'], unique=False)
    op.create_index(op.f('ix_contracts_owner_id'), 'contracts', ['owner_id'], unique=False)
    op.create_index(op.f('ix_contracts_supplier_id'), 'contracts', ['supplier_id'], unique=False)
    op.create_table('audit_log',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('logged_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('business_date', sa.Date(), nullable=False),
    sa.Column('actor_id', sa.BigInteger(), nullable=True),
    sa.Column('action', sa.Text(), nullable=False),
    sa.Column('contract_id', sa.BigInteger(), nullable=True),
    sa.Column('details', postgresql.JSONB(astext_type=sa.Text()), server_default='{}', nullable=False),
    sa.ForeignKeyConstraint(['actor_id'], ['users.id'], name=op.f('fk_audit_log_actor_id_users')),
    sa.ForeignKeyConstraint(['contract_id'], ['contracts.id'], name=op.f('fk_audit_log_contract_id_contracts')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_log'))
    )
    op.create_index('ix_audit_log_action', 'audit_log', ['action'], unique=False)
    op.create_index('ix_audit_log_contract_id_logged_at', 'audit_log', ['contract_id', 'logged_at'], unique=False)
    op.create_table('decision_tasks',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('contract_id', sa.BigInteger(), nullable=False),
    sa.Column('assignee_id', sa.BigInteger(), nullable=False),
    sa.Column('due_date', sa.Date(), nullable=False),
    sa.Column('status', sa.Enum('open', 'done', name='task_status'), nullable=False),
    sa.Column('term_end_date', sa.Date(), nullable=False),
    sa.Column('escalated_on', sa.Date(), nullable=True),
    sa.Column('escalated_to', sa.BigInteger(), nullable=True),
    sa.Column('closed_on', sa.Date(), nullable=True),
    sa.ForeignKeyConstraint(['assignee_id'], ['users.id'], name=op.f('fk_decision_tasks_assignee_id_users')),
    sa.ForeignKeyConstraint(['contract_id'], ['contracts.id'], name=op.f('fk_decision_tasks_contract_id_contracts')),
    sa.ForeignKeyConstraint(['escalated_to'], ['users.id'], name=op.f('fk_decision_tasks_escalated_to_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_decision_tasks'))
    )
    op.create_index('ix_decision_tasks_assignee_id_status', 'decision_tasks', ['assignee_id', 'status'], unique=False)
    op.create_index('uq_decision_tasks_open_per_term', 'decision_tasks', ['contract_id', 'term_end_date'], unique=True, postgresql_where=sa.text("status = 'open'"))
    op.create_table('outbox_messages',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('contract_id', sa.BigInteger(), nullable=True),
    sa.Column('to_email', sa.Text(), nullable=False),
    sa.Column('subject', sa.Text(), nullable=False),
    sa.Column('body', sa.Text(), nullable=False),
    sa.Column('sent_on', sa.Date(), nullable=False),
    sa.ForeignKeyConstraint(['contract_id'], ['contracts.id'], name=op.f('fk_outbox_messages_contract_id_contracts')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_outbox_messages'))
    )
    op.create_index(op.f('ix_outbox_messages_contract_id'), 'outbox_messages', ['contract_id'], unique=False)
    op.create_index(op.f('ix_outbox_messages_to_email'), 'outbox_messages', ['to_email'], unique=False)
    op.create_table('renewal_alerts',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('contract_id', sa.BigInteger(), nullable=False),
    sa.Column('kind', sa.String(length=32), nullable=False),
    sa.Column('milestone_date', sa.Date(), nullable=False),
    sa.Column('term_end_date', sa.Date(), nullable=False),
    sa.Column('status', sa.Enum('sent', 'skipped', name='alert_status'), nullable=False),
    sa.Column('sent_on', sa.Date(), nullable=True),
    sa.Column('recipients', postgresql.ARRAY(sa.Text()), server_default='{}', nullable=False),
    sa.ForeignKeyConstraint(['contract_id'], ['contracts.id'], name=op.f('fk_renewal_alerts_contract_id_contracts')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_renewal_alerts')),
    sa.UniqueConstraint('contract_id', 'kind', 'milestone_date', 'term_end_date', name=op.f('uq_renewal_alerts_contract_id_kind_milestone_date_term_end_date'))
    )
    op.create_index('ix_renewal_alerts_contract_id_term_end_date', 'renewal_alerts', ['contract_id', 'term_end_date'], unique=False)
    op.create_table('renewal_decisions',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('contract_id', sa.BigInteger(), nullable=False),
    sa.Column('term_end_date', sa.Date(), nullable=False),
    sa.Column('decision', sa.Enum('renew', 'renegotiate', 'exit', name='renewal_decision_type'), nullable=False),
    sa.Column('reason', sa.Text(), nullable=False),
    sa.Column('decided_by', sa.BigInteger(), nullable=False),
    sa.Column('on_behalf_of', sa.BigInteger(), nullable=True),
    sa.Column('decided_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('length(btrim(reason)) > 0', name=op.f('ck_renewal_decisions_reason_not_blank')),
    sa.ForeignKeyConstraint(['contract_id'], ['contracts.id'], name=op.f('fk_renewal_decisions_contract_id_contracts')),
    sa.ForeignKeyConstraint(['decided_by'], ['users.id'], name=op.f('fk_renewal_decisions_decided_by_users')),
    sa.ForeignKeyConstraint(['on_behalf_of'], ['users.id'], name=op.f('fk_renewal_decisions_on_behalf_of_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_renewal_decisions')),
    sa.UniqueConstraint('contract_id', 'term_end_date', name=op.f('uq_renewal_decisions_contract_id_term_end_date'))
    )

    # Audit evidence can be added but never changed or removed (NFR-05, Q53).
    op.execute(AUDIT_TRIGGER_FN)
    op.execute(AUDIT_TRIGGER)


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS audit_log_append_only ON audit_log")
    op.execute("DROP FUNCTION IF EXISTS audit_log_reject_change()")
    op.drop_table('renewal_decisions')
    op.drop_index('ix_renewal_alerts_contract_id_term_end_date', table_name='renewal_alerts')
    op.drop_table('renewal_alerts')
    op.drop_index(op.f('ix_outbox_messages_to_email'), table_name='outbox_messages')
    op.drop_index(op.f('ix_outbox_messages_contract_id'), table_name='outbox_messages')
    op.drop_table('outbox_messages')
    op.drop_index('uq_decision_tasks_open_per_term', table_name='decision_tasks', postgresql_where=sa.text("status = 'open'"))
    op.drop_index('ix_decision_tasks_assignee_id_status', table_name='decision_tasks')
    op.drop_table('decision_tasks')
    op.drop_index('ix_audit_log_contract_id_logged_at', table_name='audit_log')
    op.drop_index('ix_audit_log_action', table_name='audit_log')
    op.drop_table('audit_log')
    op.drop_index(op.f('ix_contracts_supplier_id'), table_name='contracts')
    op.drop_index(op.f('ix_contracts_owner_id'), table_name='contracts')
    op.drop_index(op.f('ix_contracts_notice_deadline'), table_name='contracts')
    op.drop_index(op.f('ix_contracts_end_date'), table_name='contracts')
    op.drop_index(op.f('ix_contracts_division'), table_name='contracts')
    op.drop_table('contracts')
    op.drop_table('users')
    op.drop_index(op.f('ix_suppliers_name'), table_name='suppliers')
    op.drop_table('suppliers')
    op.drop_index(op.f('ix_import_issues_batch_id'), table_name='import_issues')
    op.drop_table('import_issues')
    op.drop_table('app_settings')
    for name in ENUM_TYPES:
        op.execute(f"DROP TYPE IF EXISTS {name}")
