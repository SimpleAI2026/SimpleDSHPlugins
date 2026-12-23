import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { fixture, fixtureTopics, taggedMcpTable, mcpSource, mcpHeader, mcpSeparator, mcpRow, mcpTable, curatedOutput, skillOutput, mcpOutput } from './fixtures/market-data.mjs';

test('MCP Markdown 导入准确还原表格内容并保留 >1,000 的原排名', async (t) => {
  const repo = await fixture(t, { mcpMarkdown: mcpTable(
    mcpRow({ rank: 2, name: 'Alpha/Repo', description: ' A \\| B =&gt; :hedgehog: <em>字面文字</em>', tags: 'mcp, OCR' }),
    mcpRow({ rank: 4, name: 'Beta/Repo', stars: '1001' }),
    mcpRow({ rank: 5, name: 'Beta/Threshold', stars: '1,000' }),
    mcpRow({ rank: 6, name: 'Beta/Below', stars: '999' }),
  ) });
  const result = repo.run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(await readFile(repo.path(mcpOutput), 'utf8')), {
    source: mcpSource, updatedAt: '2026-12-23T11:44:00+08:00',
    repositories: [
      { id: 'mcp-repo:alpha/repo', rank: 2, name: 'Alpha/Repo', description: 'A | B =&gt; :hedgehog: <em>字面文字</em>', stars: 1001, tags: ['mcp', 'OCR'], repoUrl: 'https://github.com/Alpha/Repo' },
      { id: 'mcp-repo:beta/repo', rank: 4, name: 'Beta/Repo', description: '', stars: 1001, tags: [], repoUrl: 'https://github.com/Beta/Repo' },
    ],
  });
});

test('错误的 MCP 表报告来源行号，三份快照均不被改写', async (t) => {
  const valid = mcpRow();
  const cases = [
    ['找不到六列表头', mcpTable(valid).replace(mcpHeader, '| 标题 |'), /line 1: missing table header/],
    ['重复表头', mcpTable(valid, mcpHeader), /line 10: duplicate table header/],
    ['分隔行列数错误', mcpTable(valid).replace(mcpSeparator, '|---|---|'), /line 8: expected the table separator/],
    ['未转义竖线', mcpTable(mcpRow({ description: 'A | B' })), /line 9: expected 6 columns, found 7/],
    ['缺少一列', mcpTable('| 1 | alpha/Repo | 1,001 |  | https://github.com/alpha/Repo |'), /line 9: expected 6 columns, found 5/],
    ['表中出现空行', mcpTable(valid, '', mcpRow({ rank: 2, name: 'beta/Repo' })), /line 11: unexpected table row/],
    ['非法排名', mcpTable(mcpRow({ rank: 0 })), /line 9: 排名:/],
    ['千分位写错', mcpTable(mcpRow({ stars: '1,00' })), /line 9: GitHub Stars:/],
    ['拒绝其他网站', mcpTable(mcpRow({ url: 'https://github.com.example/alpha/Repo' })), /line 9: GitHub 仓库:/],
    ['拒绝非根地址', mcpTable(mcpRow({ url: 'https://github.com/alpha/Repo?ref=main' })), /line 9: GitHub 仓库:/],
    ['跨门槛重复仓库', mcpTable(valid, mcpRow({ rank: 2, name: 'ALPHA/repo', stars: '999' })), /line 10: duplicate 仓库/],
    ['重复排名', mcpTable(valid, mcpRow({ name: 'beta/Repo' })), /line 10: duplicate 排名/],
    ['排名和 Stars 冲突', mcpTable(valid, mcpRow({ rank: 2, name: 'beta/Repo', stars: '1,002' })), /line 10: 排名 #2: expected GitHub Stars descending/],
    ['相同 Stars 的仓库名须不区分大小写排序', mcpTable(mcpRow({ name: 'Beta/Repo' }), mcpRow({ rank: 2 })), /line 10: .*case-insensitive/],
  ];
  const paths = [curatedOutput, skillOutput, mcpOutput];
  const old = paths.map((path) => `{"old":"${path}"}\n`);
  for (const [label, mcpMarkdown, diagnostic] of cases) {
    await t.test(label, async (subtest) => {
      const repo = await fixture(subtest, { mcpMarkdown });
      await Promise.all(paths.map((path, i) => writeFile(repo.path(path), old[i])));
      const result = repo.run();
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.ok(result.stderr.startsWith(`${mcpSource}: `), result.stderr);
      assert.match(result.stderr, diagnostic);
      assert.deepEqual(await Promise.all(paths.map((path) => readFile(repo.path(path), 'utf8'))), old);
    });
  }
});

test('发布校验识别来源变化，不自动改写 MCP 快照', async (t) => {
  const repo = await fixture(t);
  const generated = repo.run();
  assert.equal(generated.status, 0, generated.stderr);
  const old = await readFile(repo.path(mcpOutput), 'utf8');
  await writeFile(repo.path(`../${mcpSource}`), mcpTable(mcpRow({ description: '新版简介' })));
  const stale = repo.run('--check');
  assert.equal(stale.status, 1, stale.stderr || stale.stdout);
  assert.match(stale.stderr, /mcp-repositories\.json.*out of date.*npm run data/);
  assert.equal(await readFile(repo.path(mcpOutput), 'utf8'), old);
});

test('同时校验两份词表：MCP 主题各命中至少三个不同仓库且没有通用 MCP 选项', async (t) => {
  const topics = fixtureTopics();
  const tags = topics.flatMap(({ aliases }) => aliases);
  const repo = await fixture(t, {
    skillCsv: `排名,仓库,GitHub Stars,Description,Tags,Skill 数量,GitHub 仓库\n1,org/skill,1001,,"${tags.join(', ')}",1,https://github.com/org/skill\n`,
    mcpMarkdown: taggedMcpTable(topics),
  });
  await writeFile(repo.path('src/data/skill-topics.json'), JSON.stringify(topics));
  const catalog = repo.path('src/data/mcp-topics.json');
  await writeFile(catalog, JSON.stringify(topics));
  const generated = repo.run();
  assert.equal(generated.status, 0, generated.stderr);
  const valid = repo.check();
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /MCP topics: 100 topics with at least 3 repositories; 3\/3/);

  for (const [label, bad, diagnostic] of [
    ['少于 100 项', topics.slice(1), /exactly 100 MCP topics/],
    ['重名', [{ ...topics[0], label: topics[1].label }, ...topics.slice(1)], /Duplicate topic label/],
    ['冲突别名', [{ ...topics[0], aliases: [' RAW-2 '] }, ...topics.slice(1)], /Conflicting topic alias raw-2/],
    ['通用 MCP 主题', [{ ...topics[0], label: 'ＭＣＰ' }, ...topics.slice(1)], /must not have a mcp topic/],
  ]) {
    await t.test(label, async () => {
      await writeFile(catalog, JSON.stringify(bad));
      const result = repo.check();
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, diagnostic);
    });
  }

  // 三个别名在前两个仓库都命中，但不能当作至少三个仓库。
  const scarce = [{ ...topics[0], aliases: ['raw-1', 'alias-a', 'alias-b'] }, ...topics.slice(1)];
  await writeFile(catalog, JSON.stringify(scarce));
  await writeFile(repo.path(`../${mcpSource}`), taggedMcpTable(scarce, tags.slice(1)));
  assert.equal(repo.run().status, 0);
  const result = repo.check();
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /topic-1 \(2\): fewer than 3 matching MCP repositories/);
});

test('首版 MCP 快照与来源表的 634 行、六列及原排名一致', async () => {
  const [markdown, json] = await Promise.all([
    readFile(new URL(`../../${mcpSource}`, import.meta.url), 'utf8'),
    readFile(new URL(`../${mcpOutput}`, import.meta.url), 'utf8'),
  ]);
  // 使用逐字符扫描的独立对照，不调用生成器或使用它的分列正则。
  const table = markdown.split('## 完整表格\n\n')[1].trimEnd().split('\n');
  assert.equal(table[0], mcpHeader);
  assert.equal(table.length - 2, 634);
  const { source, updatedAt, repositories } = JSON.parse(json);
  assert.equal(source, mcpSource);
  assert.equal(updatedAt, '2026-12-23T11:44:00+08:00');
  assert.equal(repositories.length, 634);
  for (const [i, line] of table.slice(2).entries()) {
    let text = '';
    const cells = [];
    for (let c = 1; c < line.length; c++) {
      if (line[c] === '\\' && line[c + 1] === '|') { text += '|'; c++; }
      else if (line[c] === '|') { cells.push(text.trim()); text = ''; }
      else text += line[c];
    }
    assert.equal(cells.length, 6, `来源行 ${i + 1}`);
    const [rank, name, stars, description, tags, repoUrl] = cells;
    assert.equal(Number(rank), i + 1);
    assert.deepEqual(repositories[i], { id: `mcp-repo:${name.toLowerCase()}`, rank: +rank, name, description,
      stars: Number(stars.split(',').join('')), tags: tags ? tags.split(', ') : [], repoUrl }, `来源行 ${i + 1}`);
  }
  assert.deepEqual([repositories[0].name, repositories[0].stars], ['morluto/rea', 508041]);
  assert.deepEqual([repositories.at(-1).name, repositories.at(-1).stars], ['sbroenne/mcp-server-excel', 1001]);
  assert.equal(repositories.filter(({ description }) => !description).length, 5);
  assert.equal(repositories.filter(({ tags }) => !tags.length).length, 91);
  assert.equal(new Set(repositories.flatMap(({ tags }) => tags)).size, 2985);
});
