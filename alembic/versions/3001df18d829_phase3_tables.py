"""phase3_tables

Revision ID: 3001df18d829
Revises:
Create Date: 2026-05-11 09:23:13.444166

Phase 3 schema: topical authority scoring, content gaps, SEO recommendations,
internal link suggestions, content refresh recommendations, and content plans.
Tables may already exist on running instances (created via create_all on startup).
The upgrade() guards each creation with a has_table check so this migration is
safe to run on both fresh databases and existing ones.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '3001df18d829'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _exists(conn, table: str) -> bool:
    return conn.dialect.has_table(conn, table)


def upgrade() -> None:
    conn = op.get_bind()

    if not _exists(conn, 'topical_authority_scores'):
        op.create_table(
            'topical_authority_scores',
            sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                'website_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('websites.id', ondelete='CASCADE'),
                nullable=False,
            ),
            sa.Column(
                'topic_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('topics.id', ondelete='CASCADE'),
                nullable=True,
            ),
            sa.Column('topic_name', sa.String(256), nullable=False),
            sa.Column('coverage_score', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('depth_score', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('overall_score', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('page_count', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('avg_word_count', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('tofu_ratio', sa.Float(), nullable=True),
            sa.Column('mofu_ratio', sa.Float(), nullable=True),
            sa.Column('bofu_ratio', sa.Float(), nullable=True),
            sa.Column('expected_subtopics', postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column('found_subtopics', postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column('missing_subtopics', postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column('weak_pages', postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column('llm_assessment', sa.Text(), nullable=True),
            sa.Column('computed_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
        )
        op.create_index(
            'ix_topical_authority_scores_website_id', 'topical_authority_scores', ['website_id']
        )
        op.create_index(
            'ix_topical_authority_scores_topic_id', 'topical_authority_scores', ['topic_id']
        )

    if not _exists(conn, 'content_gaps'):
        op.create_table(
            'content_gaps',
            sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                'website_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('websites.id', ondelete='CASCADE'),
                nullable=False,
            ),
            sa.Column('topic', sa.String(256), nullable=False),
            sa.Column('subtopic', sa.String(256), nullable=True),
            sa.Column('gap_type', sa.String(32), nullable=False),
            sa.Column('intent', sa.String(32), nullable=False),
            sa.Column('funnel_stage', sa.String(8), nullable=False),
            sa.Column('priority', sa.String(16), nullable=False),
            sa.Column('reason', sa.Text(), nullable=True),
            sa.Column('is_addressed', sa.Boolean(), nullable=False, server_default='false'),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
        )
        op.create_index('ix_content_gaps_website_id', 'content_gaps', ['website_id'])

    if not _exists(conn, 'seo_recommendations'):
        op.create_table(
            'seo_recommendations',
            sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                'website_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('websites.id', ondelete='CASCADE'),
                nullable=False,
            ),
            sa.Column('recommendation_type', sa.String(32), nullable=False),
            sa.Column('priority', sa.String(16), nullable=False),
            sa.Column('title', sa.String(512), nullable=False),
            sa.Column('description', sa.Text(), nullable=True),
            sa.Column('payload', postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
        )
        op.create_index('ix_seo_recommendations_website_id', 'seo_recommendations', ['website_id'])

    if not _exists(conn, 'internal_link_suggestions'):
        op.create_table(
            'internal_link_suggestions',
            sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                'source_page_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('pages.id', ondelete='CASCADE'),
                nullable=False,
            ),
            sa.Column(
                'target_page_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('pages.id', ondelete='CASCADE'),
                nullable=False,
            ),
            sa.Column('anchor_text', sa.String(512), nullable=False),
            sa.Column('relevance_score', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('reason', sa.Text(), nullable=True),
            sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
        )
        op.create_index(
            'ix_internal_link_suggestions_source_page_id',
            'internal_link_suggestions',
            ['source_page_id'],
        )
        op.create_index(
            'ix_internal_link_suggestions_target_page_id',
            'internal_link_suggestions',
            ['target_page_id'],
        )

    if not _exists(conn, 'content_refresh_recommendations'):
        op.create_table(
            'content_refresh_recommendations',
            sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                'page_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('pages.id', ondelete='CASCADE'),
                nullable=False,
            ),
            sa.Column('reason', sa.Text(), nullable=True),
            sa.Column('priority', sa.String(16), nullable=False, server_default='medium'),
            sa.Column('detected_issues', postgresql.JSON(astext_type=sa.Text()), nullable=True),
            sa.Column('status', sa.String(16), nullable=False, server_default='pending'),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
        )
        op.create_index(
            'ix_content_refresh_recommendations_page_id',
            'content_refresh_recommendations',
            ['page_id'],
        )

    if not _exists(conn, 'content_plans'):
        op.create_table(
            'content_plans',
            sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column(
                'website_id',
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey('websites.id', ondelete='CASCADE'),
                nullable=False,
            ),
            sa.Column('week_number', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('content_title', sa.String(512), nullable=False),
            sa.Column('content_type', sa.String(32), nullable=False),
            sa.Column('target_topic', sa.String(256), nullable=False),
            sa.Column('target_funnel_stage', sa.String(8), nullable=False),
            sa.Column('target_intent', sa.String(32), nullable=False),
            sa.Column('priority', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('rationale', sa.Text(), nullable=True),
            sa.Column('status', sa.String(16), nullable=False, server_default='planned'),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
        )
        op.create_index('ix_content_plans_website_id', 'content_plans', ['website_id'])


def downgrade() -> None:
    op.drop_table('content_plans')
    op.drop_table('content_refresh_recommendations')
    op.drop_table('internal_link_suggestions')
    op.drop_table('seo_recommendations')
    op.drop_table('content_gaps')
    op.drop_table('topical_authority_scores')
