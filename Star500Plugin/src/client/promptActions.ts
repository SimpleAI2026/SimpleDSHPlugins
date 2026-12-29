import { isSafeHttpUrl } from './filter.ts';
import { repositoryHref } from './repositoryFilter.ts';

export type PromptActionSource = 'usage' | 'install';

export function pluginUsagePrompt(
  plugin: { repoUrl: string },
  info: { githubCommand: string } | undefined,
): string | undefined {
  if (typeof plugin.repoUrl !== 'string' || !isSafeHttpUrl(plugin.repoUrl)) return undefined;
  if (typeof info?.githubCommand !== 'string' || !info.githubCommand.trim()) return undefined;
  return `当前插件：${plugin.repoUrl}，安装方式：${info.githubCommand}，介绍其功能以及如何使用`;
}

export function skillUsagePrompt(repo: { name: string; repoUrl: string }): string | undefined {
  const href = repositoryHref(repo);
  if (!href) return undefined;
  return `当前 Skill 仓库：${href}，介绍其中的 Skill 功能以及如何在 DSH 中使用`;
}

export function skillInstallPrompt(repo: { name: string; repoUrl: string }): string | undefined {
  const href = repositoryHref(repo);
  if (!href) return undefined;
  return `当前 Skill 仓库：${href}，请阅读仓库 README 和其中的 SKILL.md，将适合的 Skill 安装到 DSH 可识别的 skills 目录（用户级 ~/.dsh/skills/<skill-name>/ 或当前项目 .dsh/skills/<skill-name>/，保留 SKILL.md 及所需附属文件），安装后介绍其功能以及如何使用`;
}

export async function writePromptToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined') return false;
    const clipboard = navigator.clipboard;
    const writeText = clipboard?.writeText;
    if (typeof writeText !== 'function') return false;
    await writeText.call(clipboard, text);
    return true;
  } catch {
    return false;
  }
}
