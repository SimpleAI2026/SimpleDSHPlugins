ALTER TABLE agents ADD COLUMN workdir_path TEXT;
CREATE INDEX agents_runtime_workload ON agents(workspace_id, runtime_id, archived_at);
