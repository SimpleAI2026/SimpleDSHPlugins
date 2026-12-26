import type { Context } from '@deepseek-ai/cordis';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { WorkspaceService } from '../modules/workspace/service.ts';
import type { IssueService } from '../modules/issue/service.ts';
import type { CommentService } from '../modules/issue/comment-service.ts';
import type { InboxService } from '../modules/inbox/service.ts';
import type { RunService } from '../modules/run/service.ts';
import type { RunRecoveryService } from '../modules/run/recovery.ts';
import type { AgentService } from '../modules/team/agent-service.ts';
import type { SquadService } from '../modules/team/squad-service.ts';
import type { RuntimeService } from '../agent/providers/registry.ts';
import { JobProjectionService } from '../jobs.ts';
import { UiIntentService } from './ui-intents.ts';
import { createOpenTool } from './open.ts';
import { createIssueTool, createWorkspaceTool } from './workspace-issue.ts';
import { createInboxTool, createTeamTool } from './inbox-team.ts';
import { createRunTool } from './run.ts';

interface ToolServices {
  workspaces: WorkspaceService;
  issues: IssueService;
  comments: CommentService;
  inbox: InboxService;
  runs: RunService;
  recovery: RunRecoveryService;
  agents: AgentService;
  runtimes: RuntimeService;
  squads: SquadService;
}

export function registerMulticaTools(ctx: Context, services: ToolServices): UiIntentService {
  const ui = new UiIntentService();
  const jobs = new JobProjectionService(ctx, services.runs);
  ctx.effect(() => () => jobs.stop(), 'multica: job projections');
  const definitions: ToolDefinition[] = [
    createOpenTool(ui, services.runs, services.workspaces),
    createWorkspaceTool(services.workspaces),
    createIssueTool(services.issues, services.comments, services.workspaces, jobs),
    createInboxTool(services.inbox, services.workspaces),
    createTeamTool(services.agents, services.runtimes, services.squads, services.workspaces),
    createRunTool(services.runs, services.workspaces, jobs, services.recovery),
  ];
  for (const definition of definitions) {
    ctx.effect(() => ctx.tools.register(definition), `multica: tool ${definition.name}`);
  }
  return ui;
}
