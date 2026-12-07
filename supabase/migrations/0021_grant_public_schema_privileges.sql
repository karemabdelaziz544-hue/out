-- =============================================================================
-- Migration 0021: Grant Explicit Public Schema & Table Privileges (RLS Remains Gate)
-- =============================================================================
-- Purpose:
--   Migrations 0001-0020 enabled PostgreSQL Row Level Security (RLS) and created
--   Policies on all tables in `public`, without issuing explicit PostgreSQL
--   `GRANT` privileges to `authenticated` or `service_role`. On fresh Supabase
--   projects where default schema/table privileges are locked down, PostgREST
--   rejects queries with `42501: permission denied` before evaluating RLS.
--
-- Security Model:
--   1. `anon`: ZERO table, sequence, or schema privileges (revoked explicitly).
--   2. `service_role`: `USAGE` on `public` + `ALL` on tables, sequences, routines.
--   3. `authenticated`: `USAGE` on `public`, `SELECT/INSERT/UPDATE/DELETE` on
--      tables, `USAGE/SELECT` on sequences — RLS policies remain the sole gate
--      controlling which rows each role can read or mutate.
--   4. `shipment_financial_migration_audit_v`: read-only (`SELECT`) only.
--   5. Adds `public.audit_public_rls_and_grants()` callable ONLY by `service_role`
--      so integration tests can assert every `public` table has RLS enabled.
-- =============================================================================

BEGIN;

-- ─── 1. Schema USAGE Privileges ───────────────────────────────────────────────
REVOKE ALL ON SCHEMA public FROM anon;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;

-- ─── 2. Revoke Any Implicit Table / Sequence / Routine Grants From PUBLIC & anon ─
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon;

-- ─── 3. Full Backend Privileges for service_role ───────────────────────────────
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO service_role;

-- ─── 4. Standard DML + Sequence Usage for authenticated (RLS Enforced) ────────
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Keep diagnostic audit view strictly SELECT-only
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.shipment_financial_migration_audit_v FROM authenticated, anon, PUBLIC;
GRANT SELECT ON public.shipment_financial_migration_audit_v TO authenticated, service_role;

-- Ensure authenticated can invoke RLS helper functions used in policies/RPCs
GRANT EXECUTE ON FUNCTION public.get_auth_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin_or_manager() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_auth_user_company_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff_assigned_to_shipment(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_authorized_customer_for_shipment(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.setup_customer_company(text, text, text, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_shipment_financial_summary(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_customer_shipment_financial_statement(uuid) TO authenticated, service_role;

-- ─── 5. Default Privileges for Any Future Migrations in public Schema ─────────
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO authenticated;

-- ─── 6. Service-Role-Only RLS & Grant Catalog Audit RPC ───────────────────────
CREATE OR REPLACE FUNCTION public.audit_public_rls_and_grants()
RETURNS TABLE (
  table_name text,
  rls_enabled boolean,
  rls_forced boolean,
  anon_privileges text,
  authenticated_privileges text,
  service_role_privileges text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT
    c.relname::text AS table_name,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS rls_forced,
    COALESCE(
      (
        SELECT string_agg(tp.privilege_type, ',' ORDER BY tp.privilege_type)
        FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public'
          AND tp.table_name = c.relname
          AND tp.grantee = 'anon'
      ),
      ''
    ) AS anon_privileges,
    COALESCE(
      (
        SELECT string_agg(tp.privilege_type, ',' ORDER BY tp.privilege_type)
        FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public'
          AND tp.table_name = c.relname
          AND tp.grantee = 'authenticated'
      ),
      ''
    ) AS authenticated_privileges,
    COALESCE(
      (
        SELECT string_agg(tp.privilege_type, ',' ORDER BY tp.privilege_type)
        FROM information_schema.table_privileges tp
        WHERE tp.table_schema = 'public'
          AND tp.table_name = c.relname
          AND tp.grantee = 'service_role'
      ),
      ''
    ) AS service_role_privileges
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
  ORDER BY c.relname;
$$;

REVOKE ALL ON FUNCTION public.audit_public_rls_and_grants() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_public_rls_and_grants() TO service_role;

COMMIT;
