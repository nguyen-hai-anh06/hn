"""Initial schema with Vietnamese unaccent and pg_trgm indexes.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-20 00:00:00.000000
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto;")
    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent;")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm;")

    op.execute(
        """
        CREATE OR REPLACE FUNCTION immutable_unaccent_lower(text)
        RETURNS text AS $$
          SELECT replace(
            replace(lower(public.unaccent('public.unaccent', $1)), 'đ', 'd'),
            'Đ',
            'd'
          );
        $$ LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT;
        """
    )

    op.create_table(
        "animals",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("slug", sa.String(length=160), nullable=False),
        sa.Column("canonical_name_vi", sa.String(length=200), nullable=False),
        sa.Column("english_name", sa.String(length=200), nullable=True),
        sa.Column("scientific_name", sa.String(length=200), nullable=True),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("taxonomy_class_vi", sa.String(length=120), nullable=True),
        sa.Column("habitat_vi", sa.String(length=200), nullable=True),
        sa.Column("diet_vi", sa.String(length=120), nullable=True),
        sa.Column(
            "conservation_status",
            sa.String(length=16),
            server_default="UNKNOWN",
            nullable=False,
        ),
        sa.Column(
            "is_vietnam_endemic",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("short_description_vi", sa.Text(), nullable=True),
        sa.Column("fun_fact_vi", sa.Text(), nullable=True),
        sa.Column("primary_image_url", sa.Text(), nullable=True),
        sa.Column("is_curated", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("source_provider", sa.String(length=64), nullable=True),
        sa.Column("search_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index(
        "uq_animals_scientific_name",
        "animals",
        [sa.text("lower(scientific_name)")],
        unique=True,
        postgresql_where=sa.text("scientific_name IS NOT NULL"),
    )
    op.create_index(
        "idx_animals_featured",
        "animals",
        ["is_vietnam_endemic", "is_curated", sa.text("search_count DESC")],
        unique=False,
    )

    op.create_table(
        "animal_aliases",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("alias_text", sa.String(length=200), nullable=False),
        sa.Column("alias_normalized", sa.String(length=200), nullable=False),
        sa.Column("lang", sa.String(length=16), nullable=False),
        sa.Column("region", sa.String(length=16), server_default="standard", nullable=False),
        sa.Column("is_primary", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "animal_id",
            "alias_normalized",
            "region",
            name="uq_animal_aliases_animal_norm_region",
        ),
    )
    op.create_index(
        "idx_animal_aliases_norm_trgm",
        "animal_aliases",
        ["alias_normalized"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"alias_normalized": "gin_trgm_ops"},
    )
    op.create_index(
        "idx_animal_aliases_norm_prefix",
        "animal_aliases",
        ["alias_normalized"],
        unique=False,
        postgresql_ops={"alias_normalized": "text_pattern_ops"},
    )

    op.create_table(
        "animal_media",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("media_type", sa.String(length=16), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("thumbnail_url", sa.Text(), nullable=True),
        sa.Column("caption_vi", sa.String(length=300), nullable=True),
        sa.Column("author", sa.String(length=200), nullable=True),
        sa.Column("license", sa.String(length=100), nullable=True),
        sa.Column("source_name", sa.String(length=64), nullable=False),
        sa.Column("source_page_url", sa.Text(), nullable=True),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("is_verified", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("animal_id", "media_type", "url", name="uq_animal_media_unique_url"),
    )
    op.create_index(
        "idx_animal_media_lookup",
        "animal_media",
        ["animal_id", "media_type", "is_verified", "sort_order"],
        unique=False,
    )

    op.create_table(
        "animal_relations",
        sa.Column("animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("related_animal_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("relation_type", sa.String(length=32), nullable=False),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["related_animal_id"], ["animals.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("animal_id", "related_animal_id"),
    )

    op.create_table(
        "lookup_logs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("raw_query", sa.String(length=200), nullable=False),
        sa.Column("normalized_query", sa.String(length=200), nullable=False),
        sa.Column("detected_lang", sa.String(length=16), nullable=True),
        sa.Column("input_method", sa.String(length=32), server_default="text", nullable=False),
        sa.Column("matched_animal_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("result_type", sa.String(length=32), nullable=False),
        sa.Column("cache_hit", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("latency_ms", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["matched_animal_id"], ["animals.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("lookup_logs")
    op.drop_table("animal_relations")
    op.drop_index("idx_animal_media_lookup", table_name="animal_media")
    op.drop_table("animal_media")
    op.drop_index("idx_animal_aliases_norm_prefix", table_name="animal_aliases")
    op.drop_index("idx_animal_aliases_norm_trgm", table_name="animal_aliases")
    op.drop_table("animal_aliases")
    op.drop_index("idx_animals_featured", table_name="animals")
    op.drop_index("uq_animals_scientific_name", table_name="animals")
    op.drop_table("animals")
    op.execute("DROP FUNCTION IF EXISTS immutable_unaccent_lower(text);")
