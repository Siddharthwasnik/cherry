-- 20261221_EXTRACTION_design — add extraction columns to source_documents
-- Run: npx prisma migrate dev --name 20261221_EXTRACTION_design

-- Add extraction status and tracking columns
ALTER TABLE source_documents
ADD COLUMN extraction_status VARCHAR(20) NOT NULL DEFAULT 'pending',
ADD COLUMN extraction_hash VARCHAR(64),
ADD COLUMN extraction_etag VARCHAR(32),
ADD COLUMN extraction_model VARCHAR(100),
ADD COLUMN extraction_version VARCHAR(20),
ADD COLUMN extraction_cost_cents INTEGER NOT NULL DEFAULT 0,
ADD COLUMN extraction_retries INTEGER NOT NULL DEFAULT 0,
ADD COLUMN extraction_last_attempt TIMESTAMPTZ;

-- Add approval columns
ALTER TABLE source_documents
ADD COLUMN extraction_approved_by UUID,
ADD COLUMN extraction_approved_at TIMESTAMPTZ;

-- Add evidence columns
ALTER TABLE source_documents
ADD COLUMN extraction_evidence_snippet TEXT,
ADD COLUMN extraction_evidence_page INTEGER;

-- Add extraction logs audit table
CREATE TABLE extraction_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL,
  status VARCHAR(20) NOT NULL,
  previous_status VARCHAR(20),
  change_by UUID,
  change_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cost_cents INTEGER NOT NULL DEFAULT 0,
  model VARCHAR(100),
  prompt_version VARCHAR(20),
  quote_snippet TEXT,
  evidence_page INTEGER,
  evidence_snippet TEXT,
  notes TEXT,
  CONSTRAINT extraction_logs_pkey PRIMARY KEY (id),
  CONSTRAINT extraction_logs_document_fkey FOREIGN KEY (document_id) REFERENCES source_documents(id) ON DELETE CASCADE
);

-- Add indexes for extraction queries
CREATE INDEX idx_source_documents_extraction_status ON source_documents(extraction_status);
CREATE INDEX idx_source_documents_extraction_hash ON source_documents(extraction_hash);
CREATE INDEX idx_extraction_logs_document ON extraction_logs(document_id);
CREATE INDEX idx_extraction_logs_status ON extraction_logs(status);
CREATE INDEX idx_extraction_logs_at ON extraction_logs(change_at);