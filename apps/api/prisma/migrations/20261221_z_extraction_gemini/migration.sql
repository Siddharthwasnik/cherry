-- Reconcile Phase 6 extraction schema drift and switch defaults to Google Gemini.
-- The previous migration created nullable columns / a nullable model column and
-- an unreferenced extraction_logs table. This migration aligns the database with
-- prisma/schema.prisma and adds the pending extraction result payload.

-- 1. New column holding the validated extraction output awaiting human review.
ALTER TABLE source_documents
ADD COLUMN IF NOT EXISTS extraction_result JSONB;

-- 2. Reconcile model / version defaults and NOT NULL constraints.
UPDATE source_documents
SET extraction_model = 'gemini-3.5-flash-lite'
WHERE extraction_model IS NULL OR extraction_model = '';

UPDATE source_documents
SET extraction_version = 'extraction-v1'
WHERE extraction_version IS NULL OR extraction_version = '';

ALTER TABLE source_documents
ALTER COLUMN extraction_model SET DEFAULT 'gemini-3.5-flash-lite',
ALTER COLUMN extraction_model SET NOT NULL,
ALTER COLUMN extraction_version SET DEFAULT 'extraction-v1',
ALTER COLUMN extraction_version SET NOT NULL,
ALTER COLUMN extraction_etag TYPE VARCHAR(128),
ALTER COLUMN extraction_evidence_snippet TYPE VARCHAR(500)
  USING LEFT(extraction_evidence_snippet, 500);

-- 3. Foreign keys for approval and audit actors.
ALTER TABLE source_documents
ADD CONSTRAINT source_documents_extraction_approved_by_fkey
  FOREIGN KEY (extraction_approved_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE extraction_logs
ADD CONSTRAINT extraction_logs_change_by_fkey
  FOREIGN KEY (change_by) REFERENCES users(id) ON DELETE SET NULL;

-- The Prisma model uses client-generated UUIDv7 ids; drop the SQL default that
-- the earlier hand-written migration introduced to avoid schema drift.
ALTER TABLE extraction_logs
ALTER COLUMN id DROP DEFAULT;

CREATE INDEX IF NOT EXISTS idx_extraction_logs_change_by ON extraction_logs(change_by);

-- 4. Defense-in-depth RLS and least-privilege grants for the audit table.
ALTER TABLE public.extraction_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.extraction_logs FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.extraction_logs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.extraction_logs FROM authenticated;
  END IF;
END $$;
