import { defineTool } from '@deepseek-ai/dsh-tools';
import type { UiIntentService, UiIntentTarget } from './ui-intents.ts';
import type { RunService } from '../modules/run/service.ts';
import type { WorkspaceService } from '../modules/workspace/service.ts';
import { output, presentCall, presentResult } from './tool-utils.ts';

export function createOpenTool(ui: UiIntentService, runs: RunService, workspaces: WorkspaceService) {
  return defineTool({
    name: 'multica_open',
    description: 'Open the Multica workbench in a connected DSH Web/Desktop Client and optionally focus an Issue, Run, Inbox, or Team section. Returns clientReady:false when no ready Client is connected.',
    parameters: {
      area: { type: 'string', enum: ['inbox', 'issues', 'team'], description: 'Target Multica area; defaults to Issues.' },
      teamSection: { type: 'string', enum: ['agents', 'runtimes', 'squads', 'members'], description: 'Optional Team subsection.' },
      workspaceId: { type: 'string', description: 'Optional Multica Workspace UUID.' },
      issueId: { type: 'string', description: 'Optional Issue UUID to select.' },
      runId: { type: 'string', description: 'Optional Run UUID to open with its Issue.' },
    },
    output: {
      ...output(),
      presentationMeta: (_args, value: any) => ({
        multica: 1,
        uiAction: 'open',
        ok: value?.ok === true,
        clientReady: value?.clientReady === true,
        seq: value?.seq ?? null,
        intentId: value?.intentId ?? null,
        target: value?.ok ? {
          area: value?.area,
          teamSection: value?.teamSection ?? null,
          workspaceId: value?.workspaceId ?? null,
          issueId: value?.issueId ?? null,
          runId: value?.runId ?? null,
        } : null,
      }),
    },
    isConcurrencySafe: () => true,
    presentCall: () => presentCall('打开 Multica 工作台'),
    presentResult: (_args, result) => presentResult('打开 Multica 工作台', result),
    async execute(args: any): Promise<any> {
      const workspaceId = args?.workspaceId ?? workspaces.current().id;
      const run = args?.runId ? runs.get(workspaceId, args.runId) : null;
      const target: UiIntentTarget = {
        area: args?.area ?? 'issues',
        ...(args?.teamSection ? { teamSection: args.teamSection } : {}),
        workspaceId,
        ...(args?.issueId || run?.issueId ? { issueId: args.issueId ?? run?.issueId } : {}),
        ...(args?.runId ? { runId: args.runId } : {}),
      };
      return ui.request(target);
    },
  });
}
