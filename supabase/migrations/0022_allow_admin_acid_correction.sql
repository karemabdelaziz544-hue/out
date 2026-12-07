-- =============================================================================
-- Migration 0022: Allow Audited Admin-Only ACID Correction (Exact 19 Digits)
-- =============================================================================
-- Purpose:
--   Migration 0010 installed `prevent_issued_acid_modification()`, blocking ALL
--   updates to `shipment_acids.acid_number` once `status = 'issued'`.
--   Live data contains legacy non-19-digit ACID numbers that must be fixable
--   by an Admin with a full audit trail.
--
-- Security Model:
--   1. Non-admins (including manager, data_entry, scout, inspector, customer)
--      remain strictly blocked from modifying issued ACID records.
--   2. Reverting status away from 'issued' remains strictly blocked for everyone.
--   3. Admins (or service_role) may update `acid_number` on an issued record
--      ONLY when the new value is exactly 19 ASCII digits (`^\d{19}$`).
--   4. Expands `shipment_acid_history` to support `action = 'corrected'` and
--      stores `old_acid_number` alongside `acid_number` (new value).
-- =============================================================================

BEGIN;

-- ─── 1. Add old_acid_number column and 'corrected' action to audit table ──────
ALTER TABLE public.shipment_acid_history
  ADD COLUMN IF NOT EXISTS old_acid_number text;

ALTER TABLE public.shipment_acid_history
  DROP CONSTRAINT IF EXISTS shipment_acid_history_action_check;

ALTER TABLE public.shipment_acid_history
  ADD CONSTRAINT shipment_acid_history_action_check
  CHECK (action IN ('created', 'processing_started', 'issued', 'failed', 'corrected'));

-- ─── 2. Update immutability trigger to allow admin-only 19-digit corrections ──
CREATE OR REPLACE FUNCTION public.prevent_issued_acid_modification()
RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'issued' THEN
    -- Never allow reverting status away from 'issued'
    IF NEW.status IS DISTINCT FROM 'issued' THEN
      RAISE EXCEPTION 'Cannot revert status of an issued ACID record';
    END IF;

    -- Allow updating acid_number ONLY for active admins (or service_role) with a valid 19-digit value
    IF NEW.acid_number IS DISTINCT FROM OLD.acid_number THEN
      IF NOT (public.is_admin() OR auth.role() = 'service_role') THEN
        RAISE EXCEPTION 'Only administrators may correct an issued ACID record';
      END IF;

      IF NEW.acid_number IS NULL OR trim(NEW.acid_number) !~ '^\d{19}$' THEN
        RAISE EXCEPTION 'Corrected ACID number must be exactly 19 digits';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

COMMIT;
