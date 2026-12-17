-- ============================================================
-- Migration: 0034_shipment_deletions_actor_identity
-- Purpose:
--   Add acting admin identity columns (deleted_by_name, deleted_by_email)
--   to public.shipment_deletions and backfill existing audit rows
--   from public.profiles so audit records directly name who deleted
--   a shipment without requiring an extra join.
-- Safety:
--   - Additive only; never modifies prior applied migrations (0001-0033).
-- ============================================================

BEGIN;

ALTER TABLE public.shipment_deletions
  ADD COLUMN IF NOT EXISTS deleted_by_name text NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_email text NULL;

UPDATE public.shipment_deletions AS sd
SET
  deleted_by_name = COALESCE(sd.deleted_by_name, NULLIF(btrim(p.full_name), '')),
  deleted_by_email = COALESCE(sd.deleted_by_email, NULLIF(btrim(p.email), ''))
FROM public.profiles AS p
WHERE p.id = sd.deleted_by
  AND (sd.deleted_by_name IS NULL OR sd.deleted_by_email IS NULL);

COMMIT;
