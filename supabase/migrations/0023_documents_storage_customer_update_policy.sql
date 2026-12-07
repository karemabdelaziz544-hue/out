-- =============================================================================
-- Migration 0023: Customer Storage UPDATE Policy on `documents` Bucket
-- =============================================================================
-- Purpose:
--   `customerUploadShipmentDocumentAction` uploads and re-uploads shipment
--   documents to `${user.id}/${documentId}/${sanitizedFileName}` using
--   `.upload(path, buffer, { upsert: true })`.
--   Supabase Storage implements `upsert: true` on an existing object as an
--   SQL UPDATE on `storage.objects`.
--   Migrations 0002 & 0003 created INSERT, SELECT, and DELETE policies for
--   customers on `documents`, but omitted an UPDATE policy, causing customer
--   re-uploads (e.g. replacing a document after revision_required) to fail.
--
-- Security Model:
--   - Mirrors `company_documents_storage_update_own` from Migration 0006.
--   - Scopes UPDATE strictly to authenticated users inside their own folder:
--     `bucket_id = 'documents' AND (auth.uid())::text = (storage.foldername(name))[1]`.
--   - Leaves all existing Admin storage policies completely unchanged.
-- =============================================================================

BEGIN;

DROP POLICY IF EXISTS "documents_storage_update_own" ON storage.objects;
CREATE POLICY "documents_storage_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'documents'
    AND (auth.uid())::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'documents'
    AND (auth.uid())::text = (storage.foldername(name))[1]
  );

COMMIT;
