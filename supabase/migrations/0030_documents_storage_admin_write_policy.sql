-- =============================================================================
-- Migration 0030: Admin Storage Write Policies on `documents` Bucket
-- =============================================================================
-- Purpose:
--   Allow admins (profiles.role = 'admin', via public.is_admin()) to insert,
--   update, and delete objects in the `documents` bucket inside any customer's
--   folder (`<customer_id>/<document_id>/<filename>`) when uploading or
--   replacing documents on a customer's behalf.
--   Leaves existing customer owner-scoped policies (0002, 0003, 0023) untouched.
-- =============================================================================

BEGIN;

DROP POLICY IF EXISTS "documents_storage_insert_admin" ON storage.objects;
CREATE POLICY "documents_storage_insert_admin"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "documents_storage_update_admin" ON storage.objects;
CREATE POLICY "documents_storage_update_admin"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND public.is_admin()
  )
  WITH CHECK (
    bucket_id = 'documents'
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "documents_storage_delete_admin" ON storage.objects;
CREATE POLICY "documents_storage_delete_admin"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND public.is_admin()
  );

COMMIT;
