import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIFFICULTIES = {
  简单: ['simple', '简单'],
  中等: ['medium', '中等'],
  复杂: ['complex', '复杂'],
  超级复杂: ['hard', '困难'],
};

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (quoted) throw new Error('CSV 存在未闭合的引号');
  return rows;
}

export function convertTemplates(csvText) {
  const [headers, ...rows] = parseCsv(csvText);
  const required = ['编号', '游戏名称', '难度', '玩法类型', '核心玩法', '操作方式', '卡通画面', '适合的儿童创作点', '提示词'];
  if (JSON.stringify(headers) !== JSON.stringify(required)) throw new Error('CSV 表头与儿童游戏模板格式不一致');
  const seen = new Set();
  const templates = rows.map((values) => {
    const record = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
    const sourceId = Number(record['编号']);
    if (!Number.isInteger(sourceId) || sourceId <= 0 || seen.has(sourceId)) throw new Error(`无效或重复的游戏编号：${record['编号']}`);
    seen.add(sourceId);
    const difficulty = DIFFICULTIES[record['难度']];
    if (!difficulty) throw new Error(`未知难度：${record['难度']}`);
    if (!record['游戏名称'].trim() || !record['提示词'].trim()) throw new Error(`游戏 ${sourceId} 缺少名称或提示词`);
    return {
      id: `kids-game-${String(sourceId).padStart(3, '0')}`,
      sourceId,
      title: record['游戏名称'],
      projectName: `kids-game-${String(sourceId).padStart(3, '0')}`,
      difficulty: difficulty[0],
      difficultyLabel: difficulty[1],
      sourceDifficulty: record['难度'],
      category: record['玩法类型'],
      coreGameplay: record['核心玩法'],
      controls: record['操作方式'],
      artDirection: record['卡通画面'],
      creationPoint: record['适合的儿童创作点'],
      prompt: record['提示词'],
    };
  }).sort((a, b) => a.sourceId - b.sourceId);
  const difficulties = Object.entries(DIFFICULTIES).map(([source, [id, label]]) => ({
    id,
    label,
    source,
    count: templates.filter((template) => template.difficulty === id).length,
  }));
  return { version: 1, source: 'docs/kids-game-prompts/儿童卡通经典小游戏提示词样例.csv', difficulties, templates };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pluginRoot = dirname(dirname(fileURLToPath(import.meta.url)));
  const input = process.argv[2]
    ? resolve(process.argv[2])
    : join(dirname(pluginRoot), 'docs', 'kids-game-prompts', '儿童卡通经典小游戏提示词样例.csv');
  const output = join(pluginRoot, 'src', 'client', 'features', 'game', 'game-templates.json');
  const data = convertTemplates(await readFile(input, 'utf8'));
  if (data.templates.length !== 1000) throw new Error(`模板数量应为 1000，实际为 ${data.templates.length}`);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(data)}\n`, 'utf8');
  console.log(`已生成 ${data.templates.length} 个游戏模板：${data.difficulties.map((item) => `${item.label} ${item.count}`).join('、')}`);
}
