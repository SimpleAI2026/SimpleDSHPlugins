import { readFile } from 'node:fs/promises';

const catalogs = [
  { market: 'Skill', catalog: 'skill-topics.json', snapshot: 'skill-repositories.json', minRepositories: 1 },
  // 榜单本身就是 MCP 仓库，「MCP」主题没有筛选作用。
  { market: 'MCP', catalog: 'mcp-topics.json', snapshot: 'mcp-repositories.json', minRepositories: 3, forbidden: 'mcp' },
];
const readJson = async (file) => JSON.parse(await readFile(new URL(`../src/data/${file}`, import.meta.url), 'utf8'));
const normalize = (value) => value.trim().toLowerCase();
const normalizeLabel = (label) => normalize(label.normalize('NFKC')).replace(/[\s_-]+/gu, '');

function checkTopics({ market, minRepositories, forbidden }, topics, repositories) {
  if (!Array.isArray(topics) || topics.length !== 100) throw new Error(`Expected exactly 100 ${market} topics`);

  const ids = new Set();
  const labels = new Set(['全部', '无标签']);
  const byAlias = new Map();
  for (const topic of topics) {
    const { id, label, aliases } = topic ?? {};
    if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(`Invalid topic ID: ${id}`);
    if (ids.has(id)) throw new Error(`Duplicate topic ID: ${id}`);
    ids.add(id);

    const displayKey = typeof label === 'string' ? normalizeLabel(label) : '';
    if (!displayKey) throw new Error(`${id}: expected a nonempty display label`);
    if (labels.has(displayKey)) throw new Error(`Duplicate topic label: ${label}`);
    labels.add(displayKey);

    if (!Array.isArray(aliases) || aliases.length === 0) throw new Error(`${id}: expected at least one alias`);
    for (const alias of aliases) {
      const key = typeof alias === 'string' ? normalize(alias) : '';
      if (!key) throw new Error(`${id}: expected a nonempty alias`);
      if (byAlias.has(key)) throw new Error(`Conflicting topic alias ${key}: ${byAlias.get(key)} and ${id}`);
      byAlias.set(key, id);
    }
    if (forbidden && [id, displayKey, ...aliases.map(normalize)].includes(forbidden)) {
      throw new Error(`${id}: the ${market} market must not have a ${forbidden} topic`);
    }
  }

  const counts = new Map([...ids].map((id) => [id, 0]));
  let tagged = 0;
  let mapped = 0;
  const examples = [];
  for (const { name, tags } of repositories) {
    const rawTags = tags.map(normalize).filter(Boolean);
    if (!rawTags.length) continue;
    tagged += 1;
    const matched = new Set(rawTags.flatMap((tag) => byAlias.has(tag) ? [byAlias.get(tag)] : []));
    if (matched.size) {
      mapped += 1;
      for (const id of matched) counts.set(id, counts.get(id) + 1);
    } else if (examples.length < 3) {
      examples.push(`${name} (${rawTags.slice(0, 3).join(', ')})`);
    }
  }
  const scarce = [...counts].filter(([, count]) => count < minRepositories);
  if (scarce.length) {
    throw new Error(`${scarce.map(([id, count]) => `${id} (${count})`).join(', ')}: ` +
      `${minRepositories === 1 ? 'no' : `fewer than ${minRepositories}`} matching ${market} repositories`);
  }
  console.log(`${market} topics: ${counts.size} topics with at least ${minRepositories} repositories; ${mapped}/${tagged} tagged repositories mapped.`);
  if (examples.length) console.log(`Unmapped examples: ${examples.join('; ')}.`);
}

for (const config of catalogs) {
  try {
    const [topics, { repositories }] = await Promise.all([readJson(config.catalog), readJson(config.snapshot)]);
    checkTopics(config, topics, repositories);
  } catch (error) {
    console.error(`${config.catalog}: ${error.message}`);
    process.exitCode = 1;
  }
}
