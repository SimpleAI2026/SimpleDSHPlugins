ALTER TABLE runs ADD COLUMN process_fingerprint TEXT;
ALTER TABLE runs ADD COLUMN process_cleanup_confirmed INTEGER;
CREATE INDEX runs_recovery ON runs(workspace_id, status, pid, process_fingerprint);
