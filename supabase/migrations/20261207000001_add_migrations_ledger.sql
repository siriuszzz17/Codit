-- ==============================================================================
-- Codit — Registro (ledger) das migrações aplicadas
-- ==============================================================================
-- O banco remoto não tem tabela de histórico do Supabase CLI; `supabase db push`
-- reaplicaria tudo. Este ledger privado permite que `scripts/apply-migrations.mjs`
-- saiba o que já foi aplicado. Fica em schema próprio, fora da API (PostgREST).
-- ==============================================================================

CREATE SCHEMA IF NOT EXISTS codit_internal;

CREATE TABLE IF NOT EXISTS codit_internal.applied_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON SCHEMA codit_internal FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA codit_internal FROM PUBLIC, anon, authenticated;

INSERT INTO codit_internal.applied_migrations (version)
VALUES ('20261207000001_add_migrations_ledger')
ON CONFLICT (version) DO NOTHING;
