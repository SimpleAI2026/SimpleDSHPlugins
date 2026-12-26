CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  issue_prefix TEXT NOT NULL DEFAULT 'MUL',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'guest')),
  name TEXT NOT NULL,
  email TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(workspace_id, user_id)
);

CREATE TABLE workspace_counters (
  workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
  next_issue_number INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  name TEXT NOT NULL,
  description TEXT,
  local_root TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(workspace_id, name)
);

CREATE TABLE labels (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(workspace_id, name)
);

CREATE TABLE issues (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  number INTEGER NOT NULL,
  identifier TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL CHECK (status IN ('backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled')),
  priority TEXT NOT NULL CHECK (priority IN ('urgent', 'high', 'medium', 'low', 'none')),
  assignee_type TEXT CHECK (assignee_type IN ('member', 'agent', 'squad') OR assignee_type IS NULL),
  assignee_id TEXT,
  creator_type TEXT NOT NULL CHECK (creator_type IN ('member', 'agent')),
  creator_id TEXT NOT NULL,
  parent_issue_id TEXT REFERENCES issues(id),
  project_id TEXT REFERENCES projects(id),
  position REAL NOT NULL DEFAULT 0,
  stage INTEGER,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(workspace_id, number),
  UNIQUE(workspace_id, identifier),
  CHECK(parent_issue_id IS NULL OR parent_issue_id <> id)
);
CREATE INDEX issues_workspace_status ON issues(workspace_id, status, position);
CREATE INDEX issues_workspace_assignee ON issues(workspace_id, assignee_type, assignee_id);
CREATE INDEX issues_parent ON issues(workspace_id, parent_issue_id);

CREATE TABLE issue_labels (
  issue_id TEXT NOT NULL REFERENCES issues(id),
  label_id TEXT NOT NULL REFERENCES labels(id),
  PRIMARY KEY(issue_id, label_id)
);

CREATE TABLE issue_relations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  source_issue_id TEXT NOT NULL REFERENCES issues(id),
  target_issue_id TEXT NOT NULL REFERENCES issues(id),
  type TEXT NOT NULL CHECK (type IN ('blocked_by', 'duplicate_of')),
  created_at TEXT NOT NULL,
  UNIQUE(source_issue_id, target_issue_id, type),
  CHECK(source_issue_id <> target_issue_id)
);
CREATE INDEX issue_relations_target ON issue_relations(workspace_id, target_issue_id, type);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  issue_id TEXT NOT NULL REFERENCES issues(id),
  parent_id TEXT REFERENCES comments(id),
  author_type TEXT NOT NULL CHECK (author_type IN ('member', 'agent', 'system')),
  author_id TEXT,
  content TEXT NOT NULL,
  source_run_id TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX comments_issue ON comments(workspace_id, issue_id, created_at);

CREATE TABLE issue_activities (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  issue_id TEXT NOT NULL REFERENCES issues(id),
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  kind TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX issue_activities_issue ON issue_activities(workspace_id, issue_id, created_at);

CREATE TABLE subscriptions (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  issue_id TEXT NOT NULL REFERENCES issues(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  explicit INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  PRIMARY KEY(issue_id, member_id)
);

CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  owner_type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX attachments_owner ON attachments(workspace_id, owner_type, owner_id);

CREATE TABLE inbox_items (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  recipient_type TEXT NOT NULL CHECK (recipient_type = 'member'),
  recipient_id TEXT NOT NULL REFERENCES members(id),
  actor_type TEXT,
  actor_id TEXT,
  type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('action_required', 'attention', 'info')),
  issue_id TEXT REFERENCES issues(id),
  comment_id TEXT REFERENCES comments(id),
  title TEXT NOT NULL,
  body TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX inbox_active ON inbox_items(workspace_id, recipient_id, archived, created_at DESC);
CREATE INDEX inbox_issue ON inbox_items(workspace_id, recipient_id, issue_id, created_at DESC);

CREATE TABLE inbox_snoozes (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  issue_id TEXT NOT NULL REFERENCES issues(id),
  snoozed_until TEXT NOT NULL,
  snoozed_at TEXT NOT NULL,
  updates INTEGER NOT NULL DEFAULT 0,
  standalone INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(member_id, issue_id)
);
CREATE INDEX inbox_snoozes_due ON inbox_snoozes(snoozed_until);

CREATE TABLE notification_preferences (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  PRIMARY KEY(member_id, kind)
);

CREATE TABLE runtimes (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  machine_id TEXT NOT NULL,
  machine_name TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('claude', 'codex', 'antigravity')),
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

CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  owner_member_id TEXT NOT NULL REFERENCES members(id),
  name TEXT NOT NULL,
  description TEXT,
  instructions TEXT NOT NULL DEFAULT '',
  runtime_id TEXT REFERENCES runtimes(id),
  model TEXT,
  custom_args_json TEXT NOT NULL DEFAULT '[]',
  env_credential_key TEXT,
  max_concurrent_tasks INTEGER NOT NULL DEFAULT 2,
  workdir_mode TEXT NOT NULL CHECK (workdir_mode IN ('worktree', 'in_place')),
  permission_mode TEXT NOT NULL,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX agents_active_name ON agents(workspace_id, name) WHERE archived_at IS NULL;

CREATE TABLE squads (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  name TEXT NOT NULL,
  leader_agent_id TEXT NOT NULL REFERENCES agents(id),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX squads_active_name ON squads(workspace_id, name) WHERE archived_at IS NULL;

CREATE TABLE squad_members (
  squad_id TEXT NOT NULL REFERENCES squads(id),
  agent_id TEXT NOT NULL REFERENCES agents(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(squad_id, agent_id)
);

CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  issue_id TEXT REFERENCES issues(id),
  agent_id TEXT NOT NULL REFERENCES agents(id),
  runtime_id TEXT NOT NULL REFERENCES runtimes(id),
  squad_id TEXT REFERENCES squads(id),
  status TEXT NOT NULL CHECK (status IN ('queued', 'dispatched', 'running', 'completed', 'failed', 'cancelled')),
  trigger_type TEXT NOT NULL,
  trigger_id TEXT,
  prompt TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  retry_of TEXT REFERENCES runs(id),
  lease TEXT UNIQUE,
  provider_session_id TEXT,
  continuity TEXT,
  failure_reason TEXT,
  workdir_mode TEXT NOT NULL,
  workdir_path TEXT NOT NULL,
  base_commit TEXT,
  branch TEXT,
  permission_mode TEXT NOT NULL,
  authorized_at TEXT,
  pid INTEGER,
  process_started_at TEXT,
  output TEXT,
  error TEXT,
  usage_json TEXT NOT NULL DEFAULT '{}',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT
);
CREATE INDEX runs_queue ON runs(workspace_id, status, created_at, id);
CREATE INDEX runs_issue ON runs(workspace_id, issue_id, created_at DESC);
CREATE INDEX runs_agent ON runs(workspace_id, agent_id, status);
CREATE INDEX runs_runtime ON runs(workspace_id, runtime_id, status);

CREATE TABLE run_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  run_id TEXT NOT NULL REFERENCES runs(id),
  sequence INTEGER NOT NULL,
  provider TEXT NOT NULL,
  provider_type TEXT NOT NULL,
  event_json TEXT NOT NULL,
  truncated INTEGER NOT NULL DEFAULT 0,
  omitted_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(run_id, sequence)
);
CREATE INDEX run_events_workspace ON run_events(workspace_id, run_id, sequence);

CREATE TABLE runtime_sessions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  issue_id TEXT NOT NULL REFERENCES issues(id),
  agent_id TEXT NOT NULL REFERENCES agents(id),
  runtime_id TEXT NOT NULL REFERENCES runtimes(id),
  provider_session_id TEXT NOT NULL,
  last_run_id TEXT REFERENCES runs(id),
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(workspace_id, issue_id, agent_id, runtime_id)
);

CREATE TABLE idempotency_keys (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  request_id TEXT NOT NULL,
  action TEXT NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id, request_id, action)
);

CREATE TABLE event_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  type TEXT NOT NULL,
  entity_id TEXT,
  entity_version INTEGER,
  occurred_at TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX event_outbox_workspace ON event_outbox(workspace_id, seq);

CREATE TABLE ui_preferences (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  client_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id, client_id, key)
);

CREATE TABLE undo_actions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE agent_audit (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  run_id TEXT REFERENCES runs(id),
  agent_id TEXT REFERENCES agents(id),
  member_id TEXT REFERENCES members(id),
  action TEXT NOT NULL,
  resource_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX agent_audit_workspace ON agent_audit(workspace_id, created_at);
