-- multica:foreign-keys-off
CREATE TABLE runtimes_next (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  machine_id TEXT NOT NULL,
  machine_name TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('claude', 'codex', 'antigravity', 'kimi', 'dsh')),
  executable_path TEXT,
  cli_version TEXT,
  status TEXT NOT NULL CHECK (status IN ('online', 'offline', 'unavailable')),
  capabilities_json TEXT NOT NULL DEFAULT '{}',
  max_concurrent_tasks INTEGER NOT NULL DEFAULT 3,
  last_seen_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(workspace_id, machine_id, provider)
);
INSERT INTO runtimes_next (
  id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,
  max_concurrent_tasks,last_seen_at,created_at,updated_at
) SELECT
  id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,
  max_concurrent_tasks,last_seen_at,created_at,updated_at
FROM runtimes;
DROP TABLE runtimes;
ALTER TABLE runtimes_next RENAME TO runtimes;
