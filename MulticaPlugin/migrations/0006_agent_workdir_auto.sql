ALTER TABLE agents ADD COLUMN workdir_auto INTEGER NOT NULL DEFAULT 0;
UPDATE agents SET workdir_auto = 1, workdir_mode = 'worktree' WHERE workdir_mode = 'in_place';
