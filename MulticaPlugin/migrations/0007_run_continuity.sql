-- Source repository of each prepared working directory, so follow-up Runs can continue the same worktree.
-- Rows created before this migration are backfilled by the Host, which knows where managed worktrees live.
ALTER TABLE run_workdirs ADD COLUMN source_root TEXT;
ALTER TABLE runs ADD COLUMN workdir_policy TEXT NOT NULL DEFAULT 'reuse' CHECK (workdir_policy IN ('reuse', 'new'));
-- Host process that claimed the Run; recovery only settles Runs whose owner is gone.
ALTER TABLE runs ADD COLUMN owner_instance_id TEXT;
CREATE TABLE host_instances (
  id TEXT PRIMARY KEY,
  pid INTEGER NOT NULL,
  fingerprint TEXT,
  started_at TEXT NOT NULL,
  heartbeat_at TEXT NOT NULL
);
CREATE INDEX runs_lineage ON runs(workspace_id, issue_id, agent_id, status);
