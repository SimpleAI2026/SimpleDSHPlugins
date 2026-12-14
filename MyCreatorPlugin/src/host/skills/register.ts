import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SKILL_NAMES = [
  'mycreator-image',
  'mycreator-creator',
  'game-build',
  'story',
];

export function registerBundledSkills(ctx: any, packageRoot: string) {
  const definitions: any[] = [];
  for (const skillName of SKILL_NAMES) {
    const directory = join(packageRoot, 'skills', skillName);
    const filePath = join(directory, 'SKILL.md');
    if (!existsSync(filePath)) continue;
    const source = readFileSync(filePath, 'utf8');
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
    const name = match?.[1]?.match(/^name:\s*(.+)$/m)?.[1]?.trim();
    const description = match?.[1]?.match(/^description:\s*(.+)$/m)?.[1]?.trim();
    if (!name || !description || !match?.[2]?.trim()) continue;
    definitions.push({
      name,
      description,
      content: match[2],
      path: filePath,
      source: 'bundled',
      resourceBase: { kind: 'directory', path: directory },
      invocation: { modelInvocable: true, userInvocable: true },
    });
  }
  if (definitions.length === 0) return;

  const install = (scope: any) => {
    const skills = scope?.get?.('skills');
    if (!skills || typeof skills.register !== 'function') return;
    for (const def of definitions) {
      scope.effect(() => skills.register(def), `mycreator: skill ${def.name}`);
    }
  };

  if (ctx.get?.('skills')) {
    install(ctx);
  } else if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['skills'], install);
    } catch {
      /* optional skills service */
    }
  }
}
