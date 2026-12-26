ALTER TABLE agents ADD COLUMN reasoning_effort TEXT;
ALTER TABLE runs ADD COLUMN model TEXT;
ALTER TABLE runs ADD COLUMN reasoning_effort TEXT;
ALTER TABLE runs ADD COLUMN effective_model TEXT;
ALTER TABLE runs ADD COLUMN effective_reasoning_effort TEXT;
ALTER TABLE runs ADD COLUMN model_snapshot_source TEXT NOT NULL DEFAULT 'legacy-unknown'
  CHECK (model_snapshot_source IN ('legacy-unknown', 'agent'));
