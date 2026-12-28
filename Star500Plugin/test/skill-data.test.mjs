import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fixture as marketFixture, fixtureTopics, taggedMcpTable, skillSource, skillHeader as columns, curatedOutput, skillOutput } from './fixtures/market-data.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const updatedAt = '2026-12-22T20:59:00+08:00';

const fixture = (t, skillCsv) => marketFixture(t, { skillCsv });

test('生成命令写入独立 Skill 快照，保留多行原文、原排名和 >1000 门槛', async (t) => {
  const csv = '\uFEFF' + [
    columns,
    '4,zeta/Below,1000,,,0,https://github.com/zeta/Below',
    '3,Beta/Repo,1001,,,0,https://github.com/Beta/Repo',
    '1,alpha/Repo,1001,"  试例, ""quoted""\r\n<em>原文</em>  ","MCP, mcp-server, mcp",2,https://github.com/alpha/Repo',
    '5,zeta/Last,999,,,0,https://github.com/zeta/Last',
  ].join('\r\n') + '\r\n';
  const repo = await fixture(t, csv);
  await writeFile(repo.path('../docs/skill-market/skill-market-2027-01-01.csv'), '不是当前配置的 Skill CSV');

  const result = repo.run();

  assert.equal(result.status, 0, result.stderr);
  assert.ok(await stat(repo.path(skillOutput), { throwIfNoEntry: false }), '生成命令未写入独立 Skill 快照');
  const snapshot = JSON.parse(await readFile(repo.path(skillOutput), 'utf8'));
  assert.equal(snapshot.source, skillSource);
  assert.equal(snapshot.updatedAt, updatedAt);
  assert.deepEqual(snapshot.repositories, [
    { id: 'skill-repo:alpha/repo', rank: 1, name: 'alpha/Repo', description: '  试例, "quoted"\r\n<em>原文</em>  ', stars: 1001, tags: ['MCP', 'mcp-server', 'mcp'], skillCount: 2, repoUrl: 'https://github.com/alpha/Repo' },
    { id: 'skill-repo:beta/repo', rank: 3, name: 'Beta/Repo', description: '', stars: 1001, tags: [], skillCount: 0, repoUrl: 'https://github.com/Beta/Repo' },
  ]);
  const curated = JSON.parse(await readFile(repo.path(curatedOutput), 'utf8'));
  assert.equal(curated.count, 1);
  assert.equal(curated.plugins[0].description, 'Kept trimmed');
});

function skillRow({ rank = '1', name = 'alpha/Repo', stars = '1001', description = '', tags = '', skillCount = '0', url = `https://github.com/${name}` } = {}) {
  return [rank, name, stars, description, tags, skillCount, url].join(',');
}

const withRows = (...rows) => [columns, ...rows].join('\r\n');

test('拒绝格式、字段或排名错误，不生成任何部分快照', async (t) => {
  const first = skillRow({ description: '"首行\r\n说明"' });
  const lower = { rank: '2', name: 'beta/Repo', stars: '999' };
  const cases = [
    ['空 CSV', '', /record 1:.*empty/i],
    ['缺少表头列', columns.replace(',Tags', '') + '\n' + skillRow(), /record 1:.*missing column.*Tags/i],
    ['重复表头列', columns.replace(',Tags', ',Description') + '\n' + skillRow(), /record 1:.*duplicate column.*Description/i],
    ['额外表头', columns + ',extra\n' + skillRow(), /record 1:.*unexpected column.*extra/i],
    ['少一个数据字段（逻辑行号不跳过引号中换行）', withRows(first, '2,beta/Repo,999,,0,https://github.com/beta/Repo'), /record 3:.*7 columns/i],
    ['多一个数据字段', withRows(skillRow() + ',extra'), /record 2:.*7 columns/i],
    ['空白记录', withRows('', skillRow()), /record 2:.*7 columns/i],
    ['不闭合的引号', withRows('1,alpha/Repo,1001,"unclosed'), /record 2:.*unclosed quote/i],
    ['未引用字段中的引号', withRows(skillRow({ description: 'a"b"' })), /record 2:.*unexpected quote/i],
    ['闭合引号后的字符', withRows(skillRow({ description: '"a"b' })), /record 2:.*closing quote/i],
    ['排名必须为正数', withRows(skillRow({ rank: '0' })), /record 2:.*排名/i],
    ['空 Star 不是数字', withRows(skillRow({ stars: '' })), /record 2:.*GitHub Stars/i],
    ['数字字段内不允许结尾换行', withRows(skillRow({ stars: '"1001\n"' })), /record 2:.*GitHub Stars/i],
    ['拒绝指数形式 Star', withRows(skillRow({ stars: '2e3' })), /record 2:.*GitHub Stars/i],
    ['拒绝超过安全整数范围的 Star', withRows(skillRow({ stars: '9007199254740992' })), /record 2:.*GitHub Stars/i],
    ['拒绝门槛下记录的负 Skill 数量', withRows(first, skillRow({ ...lower, skillCount: '-1' })), /record 3:.*Skill 数量/i],
    ['名称必须包含合法 owner 和仓库两段路径', withRows(skillRow({ name: 'alpha/repo/extra' })), /record 2:.*仓库/i],
    ['拒绝规范化后变成父路径的仓库名', withRows(skillRow({ name: 'alpha/..' })), /record 2:.*仓库/i],
    ['仓库名和地址内不允许结尾换行', withRows(skillRow({ name: '"alpha/Repo\n"', url: '"https://github.com/alpha/Repo\n"' })), /record 2:.*仓库/i],
    ['跨门槛仓库重复，不区分大小写', withRows(first, skillRow({ ...lower, name: 'ALPHA/repo' })), /record 3:.*duplicate.*仓库/i],
    ['跨门槛排名重复', withRows(first, skillRow({ ...lower, rank: '1' })), /record 3:.*duplicate.*排名/i],
    ['排名顺序按 Star 降序', withRows(first, skillRow({ ...lower, stars: '1002' })), /record 3:.*排名.*GitHub Stars/i],
    ['未入榜的同 Star 记录也要按小写名称排序', withRows(skillRow({ stars: '1000', name: 'Beta/Repo' }), skillRow({ ...lower, name: 'alpha/Repo', stars: '1000' })), /record 3:.*排名.*仓库/i],
  ];
  for (const url of [
    'http://github.com/alpha/Repo', 'https://github.example/alpha/Repo', 'https://github.com.evil.example/alpha/Repo',
    'https://login@github.com/alpha/Repo', 'https://github.com:443/alpha/Repo', 'https://github.com/alpha/AnotherRepo',
    'https://github.com/alpha/Repo?', 'https://github.com/alpha/Repo#', 'https://github.com/alpha/Repo/tree/main',
    'https://github.com/alpha/Repo/', 'https://github.com/%61lpha/Repo', 'javascript:;'
  ]) {
    cases.push([`拒绝非确切 GitHub 根链接 ${url}`, withRows(skillRow({ url })), /record 2:.*GitHub 仓库/i]);
  }

  for (const [name, csv, message] of cases) {
    await t.test(name, async (subtest) => {
      const repo = await fixture(subtest, csv);
      const result = repo.run();
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.ok(result.stderr.includes(`${skillSource}:`), result.stderr);
      assert.match(result.stderr, message);
      assert.equal(await stat(repo.path(skillOutput), { throwIfNoEntry: false }), undefined);
      assert.equal(await stat(repo.path(curatedOutput), { throwIfNoEntry: false }), undefined);
    });
  }
});

test('校验命令拒绝任一缺失或过期的快照，且不修复或改写文件', async (t) => {
  const csv = withRows(skillRow());
  const clean = await fixture(t, csv);
  const generated = clean.run();
  assert.equal(generated.status, 0, generated.stderr);
  const checked = clean.run('--check');
  assert.equal(checked.status, 0, checked.stderr);

  for (const [affected, unaffected] of [[curatedOutput, skillOutput], [skillOutput, curatedOutput]]) {
    const good = await readFile(clean.path(unaffected));
    for (const stale of [false, true]) {
      await t.test(`${affected} ${stale ? '已过期' : '缺失'}`, async (subtest) => {
        const broken = await fixture(subtest, csv);
        const outdated = Buffer.from('{"snapshot":"stale"}\n');
        await writeFile(broken.path(unaffected), good);
        if (stale) await writeFile(broken.path(affected), outdated);

        const result = broken.run('--check');

        assert.equal(result.status, 1, result.stderr || result.stdout);
        assert.ok(result.stderr.includes(`${affected} is missing or out of date. Run npm run data.`), result.stderr);
        if (stale) assert.deepEqual(await readFile(broken.path(affected)), outdated);
        else assert.equal(await stat(broken.path(affected), { throwIfNoEntry: false }), undefined);
        assert.deepEqual(await readFile(broken.path(unaffected)), good);
      });
    }
  }
});

test('发布数据校验接受 100 个有仓库的主题，拒绝无效词表', async (t) => {
  const topics = fixtureTopics();
  const repo = await marketFixture(t, {
    skillCsv: withRows(skillRow({ tags: `"${topics.map(({ aliases }) => aliases[0]).join(', ')}"` })),
    mcpMarkdown: taggedMcpTable(topics),
  });
  await writeFile(repo.path('src/data/mcp-topics.json'), JSON.stringify(topics));
  const output = repo.run();
  assert.equal(output.status, 0, output.stderr);
  const check = async (catalog) => {
    await writeFile(repo.path('src/data/skill-topics.json'), JSON.stringify(catalog));
    return repo.check();
  };
  const valid = await check(topics);
  assert.equal(valid.status, 0, valid.stderr);

  for (const [reason, catalog, error] of [
    ['缺少一项', topics.slice(0, 99), /exactly 100/],
    ['空名', [{ ...topics[0], label: '  ' }, ...topics.slice(1)], /display label/],
    ['重复 ID', [{ ...topics[0], id: 'topic-2' }, ...topics.slice(1)], /duplicate.*ID/i],
    ['重名', [{ ...topics[0], label: '  分类 2  ' }, ...topics.slice(1)], /duplicate.*label/i],
    ['冲突别名', [{ ...topics[0], aliases: [' RAW-2 '] }, ...topics.slice(1)], /conflicting.*raw-2/i],
    ['零命中', [{ ...topics[0], aliases: ['not-in-snapshot'] }, ...topics.slice(1)], /topic-1.*no matching/i],
  ]) {
    await t.test(reason, async () => {
      const result = await check(catalog);
      assert.equal(result.status, 1, result.stdout || result.stderr);
      assert.match(result.stderr, error);
    });
  }
});

// 独立 CSV 对照：用带分隔符的字段 token，而非导入生成器的 lexer 或记录映射。
function csvRows(text) {
  const input = text.replace(/^\uFEFF/, '');
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|[\r\n]|$)/gy;
  const rows = [];
  let current = [];
  let consumed = 0;
  for (const token of input.matchAll(field)) {
    const [raw, quoted, unquoted, delimiter] = token;
    if (!raw && current.length === 0) break;
    consumed = token.index + raw.length;
    current.push(quoted === undefined ? unquoted : quoted.replaceAll('""', '"'));
    if (delimiter !== ',') {
      rows.push(current);
      current = [];
    }
  }
  assert.equal(consumed, input.length, `CSV 对照未完整读取，在位置 ${consumed} 停止`);
  assert.deepEqual(current, []);
  return rows;
}

test('首版快照的每一行、七列和总量均与来源 CSV 一致', async () => {
  const [csv, json] = await Promise.all([
    readFile(join(root, '..', skillSource), 'utf8'),
    readFile(join(root, skillOutput), 'utf8'),
  ]);
  const [header, ...rows] = csvRows(csv);
  const { source, updatedAt: time, repositories } = JSON.parse(json);
  assert.deepEqual(header, columns.split(','));
  assert.equal(source, skillSource);
  assert.equal(time, updatedAt);
  assert.equal(rows.length, 1581);
  assert.equal(repositories.length, 1581);

  for (const [index, row] of rows.entries()) {
    assert.equal(row.length, 7, `CSV record ${index + 2}`);
    const [rank, name, stars, description, tags, skillCount, repoUrl] = row;
    assert.equal(Number(rank), index + 1, `CSV rank ${rank}`);
    assert.deepEqual(repositories[index], {
      rank: Number(rank), name, stars: Number(stars), description,
      tags: tags.trim().split(/\s*,\s*/u).filter(Boolean),
      skillCount: Number(skillCount), repoUrl, id: `skill-repo:${name.toLowerCase()}`,
    }, `CSV rank ${rank} (${name})`);
  }

  const identity = ({ rank, name, stars }) => ({ rank, name, stars });
  assert.deepEqual(identity(repositories[0]), { rank: 1, name: 'morluto/rea', stars: 507404 });
  assert.deepEqual(identity(repositories.at(-1)), { rank: 1581, name: 'officecli/officedex', stars: 1001 });
  assert.equal(new Set(repositories.map(({ id }) => id)).size, 1581);
  assert.equal(repositories.filter(({ description }) => !description.trim()).length, 53);
  assert.equal(repositories.filter(({ tags }) => tags.length === 0).length, 432);
  assert.equal(new Set(repositories.flatMap(({ tags }) => tags.map((tag) => tag.toLowerCase()))).size, 4385);
  assert.equal(repositories.reduce((count, { skillCount }) => count + skillCount, 0), 46127);
});
