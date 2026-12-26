ALTER TABLE runs ADD COLUMN trigger_member_id TEXT REFERENCES members(id);
CREATE INDEX runs_trigger_member ON runs(workspace_id, trigger_member_id, agent_id, issue_id);
