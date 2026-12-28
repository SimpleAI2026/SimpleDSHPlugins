export interface SquadContextMember {
  id: string;
  name: string;
  description?: string | null;
}

export interface SquadLeaderContextInput {
  squadName: string;
  issueId: string;
  issueIdentifier: string;
  members: readonly SquadContextMember[];
  delegateCommand: string;
}

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function inline(value: string, max: number): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return collapsed.length > max ? `${collapsed.slice(0, max - 1)}…` : collapsed;
}

/**
 * Instructions appended for a Squad leader Run only. The task prompt stored on the
 * Run is never rewritten; this text is composed when the provider process starts.
 */
export function buildSquadLeaderContext(input: SquadLeaderContextInput): string | null {
  const members = input.members.filter((member) => Boolean(member.id));
  if (!members.length) return null;
  const lines = [
    '## Squad delegation (Multica)',
    `You are the leader of the squad "${inline(input.squadName, 120)}". For issue ${inline(input.issueIdentifier, 40)} (issueId: ${input.issueId}), these squad members are available for delegation:`,
    ...members.map((member) => {
      const description = member.description?.trim() ? `: ${inline(member.description, 200)}` : '';
      return `- ${inline(member.name, 120)} (agentId: ${member.id})${description}`;
    }),
    'To delegate work, run this command with your shell tool:',
    `${shellQuote(input.delegateCommand)} squad.delegate ${shellQuote(JSON.stringify({ issueId: input.issueId, agentId: '<member agentId>', prompt: '<self-contained task for the member>' }))}`,
    'The command prints a runId when the delegation is accepted. Each delegated member runs in its own worktree, so include every file path, requirement and expected result in the prompt. Only the listed members accept delegation. Never print or share bridge environment variables.',
  ];
  return lines.join('\n');
}
