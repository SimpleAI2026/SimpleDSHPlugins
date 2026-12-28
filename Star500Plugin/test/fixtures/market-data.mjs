import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const skillSource = 'docs/skill-market/skill-market-2026-12-22.csv';
export const skillHeader = '排名,仓库,GitHub Stars,Description,Tags,Skill 数量,GitHub 仓库';
export const mcpSource = 'docs/mcp-market/mcp-market-2026-12-23.md';
export const mcpHeader = '| 排名 | 仓库 | GitHub Stars | Description | Tags | GitHub 仓库 |';
export const mcpSeparator = '|---|---|---|---|---|---|';
export const curatedOutput = 'src/data/curated.json';
export const skillOutput = 'src/data/skill-repositories.json';
export const mcpOutput = 'src/data/mcp-repositories.json';
export const modelSource = 'docs/model-leaderboards/model-leaderboards-2026-12-27.csv';
export const modelHfSource = 'docs/model-leaderboards/model-leaderboards-hf-benchmarks-2026-12-27.csv';
export const modelOutput = 'src/data/model-leaderboards.json';
export const modelHeader = 'source,board_id,board,domain,original_category,ranking_basis,rank,model,organization,metric,value,unit,direction,lower_bound,upper_bound,votes_or_count,license,open_weights,source_date,fetched_at,source_url,extra';
export const modelHfHeader = 'domain,original_field,benchmark,leader,entries,dataset,collected_details,fetched_at,source_url';

export const mcpRow = ({ rank = 1, name = 'alpha/Repo', stars = '1,001', description = '', tags = '', url = `https://github.com/${name}` } = {}) =>
  `| ${rank} | ${name} | ${stars} | ${description} | ${tags} | ${url} |`;
export const mcpTable = (...rows) => ['# Snapshot', '', '| 来源 | 条目数 |', '|---|---|', '| GitHub | 3 |', '', mcpHeader, mcpSeparator, ...rows, ''].join('\r\n');

export async function fixture(t, {
  skillCsv = `${skillHeader}\n1,org/skill,1001,,,1,https://github.com/org/skill\n`,
  mcpMarkdown = mcpTable(mcpRow()),
  modelCsv = `${modelHeader}\nLMArena,arena-text,文本综合,文本生成,text,用户投票,1,Model-A,Org-A,Arena Score,1400,Arena 分,越高越好,1390,1410,1000,Proprietary,false,2026-12-26,2026-12-27T14:41:58+08:00,https://lmarena.ai/leaderboard,\n`,
  modelHfCsv = `${modelHfHeader}\n智能体,Agents,bench-1,Model-A,10,org/bench-1,true,2026-12-27T14:41:58+08:00,https://huggingface.co/spaces\n`,
} = {}) {
  const parent = await realpath(tmpdir());
  const workspace = await mkdtemp(join(parent, 'star500-market-data-'));
  const plugin = join(workspace, 'Star500Plugin');
  t.after(async () => {
    assert.equal(dirname(workspace), parent);
    assert.equal(await realpath(workspace), workspace);
    await rm(workspace, { recursive: true });
  });
  await Promise.all(['docs', 'docs/dsh-star-plugins', 'docs/skill-market', 'docs/mcp-market', 'docs/model-leaderboards/snapshots', 'Star500Plugin/scripts', 'Star500Plugin/src/data'].map((dir) => mkdir(join(workspace, dir), { recursive: true })));
  await Promise.all([
    ...['generate-data.mjs', 'check-topics.mjs', 'composite-leaderboards.mjs', 'model-aliases.json'].map((script) => copyFile(join(root, 'scripts', script), join(plugin, 'scripts', script))),
    copyFile(join(root, 'package.json'), join(plugin, 'package.json')),
    writeFile(join(workspace, 'docs/dsh-star-plugins/dsh-star-top500-2026-12-21.csv'), [
      'Stars排名,插件,条目ID,简介,市场分类,GitHub Stars,市场页面,GitHub 仓库',
      '1,Legacy plugin,org/legacy, Kept trimmed ,Legacy,501,,https://github.com/org/legacy',
    ].join('\n')),
    writeFile(join(plugin, 'src/data/purposes.json'), JSON.stringify({
      purposes: [{ id: 'legacy', label: 'Legacy purpose' }], byPlugin: { 'org/legacy': ['legacy'] },
    })),
    writeFile(join(workspace, skillSource), skillCsv),
    writeFile(join(workspace, mcpSource), mcpMarkdown),
    writeFile(join(workspace, modelSource), modelCsv),
    writeFile(join(workspace, modelHfSource), modelHfCsv),
    writeFile(join(workspace, 'docs/model-leaderboards/snapshots/four-sources-2026-12-27.json'), JSON.stringify({
      snapshotDate: '2026-12-27',
      capturedAt: '2026-12-27T12:00:00.000Z',
      distributionMode: 'local-personal-only',
      artificialAnalysisIncluded: true,
      artificialAnalysis: {
        updatedAt: '2026-12-27',
        models: [
          { model: 'Model-A Max', slug: 'model-a', vendorHint: 'OpenAI', intelligenceIndex: 60, costPerTaskUsd: 5, timePerTaskMin: 10, ttftSec: 20, contextWindow: 1000000, openWeights: false, releaseDate: '2026-12-10' },
        ],
      },
      openRouterCatalog: [],
      lmarenaRows: [{ source: 'LMArena', board_id: 'arena-text', model: 'Model-A (Max)', organization: 'openai', value: '1500' }],
      openrouterRankRows: [],
      githubRows: [],
    })),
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
