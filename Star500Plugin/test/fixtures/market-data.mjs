import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const skillSource = 'docs/skill-market-2026-12-22.csv';
export const skillHeader = '排名,仓库,GitHub Stars,Description,Tags,Skill 数量,GitHub 仓库';
export const mcpSource = 'docs/mcp-market-2026-12-23.md';
export const mcpHeader = '| 排名 | 仓库 | GitHub Stars | Description | Tags | GitHub 仓库 |';
export const mcpSeparator = '|---|---|---|---|---|---|';
export const curatedOutput = 'src/data/curated.json';
export const skillOutput = 'src/data/skill-repositories.json';
export const mcpOutput = 'src/data/mcp-repositories.json';

export const mcpRow = ({ rank = 1, name = 'alpha/Repo', stars = '1,001', description = '', tags = '', url = `https://github.com/${name}` } = {}) =>
  `| ${rank} | ${name} | ${stars} | ${description} | ${tags} | ${url} |`;
export const mcpTable = (...rows) => ['# Snapshot', '', '| 来源 | 条目数 |', '|---|---|', '| GitHub | 3 |', '', mcpHeader, mcpSeparator, ...rows, ''].join('\r\n');

export async function fixture(t, {
  skillCsv = `${skillHeader}\n1,org/skill,1001,,,1,https://github.com/org/skill\n`,
  mcpMarkdown = mcpTable(mcpRow()),
} = {}) {
  const parent = await realpath(tmpdir());
  const workspace = await mkdtemp(join(parent, 'star500-market-data-'));
  const plugin = join(workspace, 'Star500Plugin');
  t.after(async () => {
    assert.equal(dirname(workspace), parent);
    assert.equal(await realpath(workspace), workspace);
    await rm(workspace, { recursive: true });
  });
  await Promise.all(['docs', 'Star500Plugin/scripts', 'Star500Plugin/src/data'].map((dir) => mkdir(join(workspace, dir), { recursive: true })));
  await Promise.all([
    ...['generate-data.mjs', 'check-topics.mjs'].map((script) => copyFile(join(root, 'scripts', script), join(plugin, 'scripts', script))),
    copyFile(join(root, 'package.json'), join(plugin, 'package.json')),
    writeFile(join(workspace, 'docs/dsh-star-top500-2026-12-21.csv'), [
      'Stars排名,插件,条目ID,简介,市场分类,GitHub Stars,市场页面,GitHub 仓库',
      '1,Legacy plugin,org/legacy, Kept trimmed ,Legacy,501,,https://github.com/org/legacy',
    ].join('\n')),
    writeFile(join(plugin, 'src/data/purposes.json'), JSON.stringify({
      purposes: [{ id: 'legacy', label: 'Legacy purpose' }], byPlugin: { 'org/legacy': ['legacy'] },
    })),
    writeFile(join(workspace, skillSource), skillCsv),
    writeFile(join(workspace, mcpSource), mcpMarkdown),
  ]);
  const options = { cwd: plugin, encoding: 'utf8', timeout: 10_000 };
  return {
    run: (...args) => spawnSync(process.execPath, ['scripts/generate-data.mjs', ...args], options),
    check: () => spawnSync('npm', ['run', 'data:check'], options),
    path: (file) => join(plugin, file),
  };
}

export const fixtureTopics = () => Array.from({ length: 100 }, (_, i) => ({ id: `topic-${i + 1}`, label: `分类 ${i + 1}`, aliases: [`raw-${i + 1}`] }));
export const taggedMcpTable = (topics, lastTags = topics.flatMap(({ aliases }) => aliases)) => {
  const tags = topics.flatMap(({ aliases }) => aliases).join(', ');
  return mcpTable(
    mcpRow({ rank: 1, name: 'alpha/Repo', tags }),
    mcpRow({ rank: 2, name: 'beta/Repo', tags }),
    mcpRow({ rank: 3, name: 'gamma/Repo', tags: lastTags.join(', ') }),
  );
};
