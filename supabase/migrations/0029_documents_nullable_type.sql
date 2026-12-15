-- ============================================================
-- Migration: 0029_documents_nullable_type
-- Description: Allow NULL document_type on public.documents so unclassified
--              inbound WhatsApp attachments do not collide with the partial
--              unique index documents_shipment_document_type_idx.
-- Safe & Idempotent: Can be run repeatedly without errors.
-- ============================================================

ALTER TABLE public.documents
  ALTER COLUMN document_type DROP NOT NULL;
