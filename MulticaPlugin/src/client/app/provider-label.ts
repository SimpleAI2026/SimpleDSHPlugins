export function providerDisplayName(provider: string): string {
  if (provider === 'claude') return 'Claude Code';
  if (provider === 'codex') return 'Codex';
  if (provider === 'antigravity') return 'Antigravity';
  if (provider === 'kimi') return 'Kimi';
  if (provider === 'dsh') return 'DeepSeek Harness';
  return provider;
}
