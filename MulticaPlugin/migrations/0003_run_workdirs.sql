CREATE TABLE run_workdirs (
  run_id TEXT PRIMARY KEY REFERENCES runs(id),
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  original_path TEXT NOT NULL,
  actual_path TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('worktree', 'in_place')),
  base_commit TEXT,
  branch TEXT,
  diff_summary_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(workspace_id, run_id)
);
CREATE INDEX run_workdirs_original_path ON run_workdirs(workspace_id, original_path, mode);
