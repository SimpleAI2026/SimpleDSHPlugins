import { useMulticaLocale, type LocaleCode } from './locale.ts';

export type TeamLocale = LocaleCode;

const TEAM_KEYS = [
  'newAgent', 'refresh', 'retry', 'searchAgents', 'all', 'active', 'archived', 'noAgents', 'noAgentsBody', 'noMatches',
  'availability', 'workload', 'online', 'offline', 'unavailable', 'idle', 'queued', 'working', 'runs', 'edit', 'copy', 'archive', 'restore',
  'confirmArchive', 'back', 'createAgent', 'editAgent', 'identity', 'instructions', 'runtimeModel', 'execution', 'access', 'name', 'description',
  'runtime', 'model', 'modelPlaceholder', 'customArgs', 'concurrency', 'workdirMode', 'worktree', 'inPlace', 'workdirAuto', 'workdirAutoHint', 'workdirPath', 'permission',
  'defaultPermission', 'autonomous', 'configuredEnv', 'processOnly', 'persistent', 'persistValues', 'newEnv', 'removeEnv', 'unsaved', 'cancel',
  'save', 'saving', 'blockedArgs', 'envSaved', 'runtimeSwitch', 'currentWork', 'recentWork', 'noRuns', 'runtimesTitle', 'runtimesBody', 'probe',
  'probing', 'installHelp', 'installBody', 'executable', 'version', 'machine', 'models', 'noModels', 'protocol', 'resume', 'steering', 'interrupt',
  'supported', 'unsupported', 'membersTitle', 'localMode', 'membersBody', 'role', 'owner', 'memberId', 'loadFailed', 'emptyRuntimes', 'newSquad',
  'createSquad', 'editSquad', 'squadsTitle', 'squadsBody', 'noSquads', 'leader', 'members', 'leaderUnavailable', 'confirmArchiveSquad',
  'agentsTitle', 'loading', 'copyName', 'memberCount', 'modelEffort', 'workloadSummary', 'envFormatError', 'keepEditing', 'discardChanges', 'archiveAgentBody', 'archiveSquadBody',
  'guideTitle', 'guideBody', 'guideCli', 'guideRuntime', 'guideAgent', 'guideDispatch', 'guideRuntimeStatus', 'remoteTitle', 'remoteUnsupported',
] as const;

export type TeamCopy = Record<(typeof TEAM_KEYS)[number], string>;

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) => name in values ? String(values[name]) : match);
}

export function useTeamCopy(): TeamCopy {
  const locale = useMulticaLocale();
  return Object.fromEntries(TEAM_KEYS.map((key) => [key, locale.t(`team.${key}`)])) as TeamCopy;
}
