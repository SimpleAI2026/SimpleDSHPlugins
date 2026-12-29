import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

async function loadPromptModule() {
  const result = await build({
    entryPoints: [join(root, 'src/client/promptActions.ts')],
    write: false,
    bundle: true,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const prompts = await loadPromptModule();
const curated = JSON.parse(await readFile(join(root, 'src/data/curated.json'), 'utf8')).plugins;
const installCommands = JSON.parse(await readFile(join(root, 'src/data/install-commands.json'), 'utf8')).commands;
const skillRepos = JSON.parse(await readFile(join(root, 'src/data/skill-repositories.json'), 'utf8')).repositories;

async function withNavigator(value, fn) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value });
  try {
    return await fn();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
    else delete globalThis.navigator;
  }
}

test('pluginUsagePrompt matches the rank 1 sample with 以及如何使用 and exact repoUrl/githubCommand', () => {
  const p = curated.find((item) => item.id === 'nexu-io/open-design--packages-dsh-runtime');
  assert.ok(p);
  assert.equal(p.rank, 1);
  const text = prompts.pluginUsagePrompt(p, installCommands[p.id]);
  assert.equal(
    text,
    '当前插件：https://github.com/nexu-io/open-design/tree/main/packages/dsh-runtime，安装方式：dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime，介绍其功能以及如何使用',
  );
  assert.ok(!text.includes('比如何使用'));
  assert.ok(!text.includes('undefined'));
});

test('pluginUsagePrompt uses githubCommand with #path subdirectory instead of npm installSpec', () => {
  const p = curated.find((item) => item.id === 'tt-a1i/archify--integrations-deepseek-harness');
  const info = installCommands[p.id];
  assert.equal(info.installSource, 'npm');
  assert.notEqual(info.installSpec, info.githubCommand);
  const text = prompts.pluginUsagePrompt(p, info);
  assert.equal(text, `当前插件：${p.repoUrl}，安装方式：${info.githubCommand}，介绍其功能以及如何使用`);
  assert.ok(text.includes('dsh plugin --profile web add github:tt-a1i/archify#path:/integrations/deepseek-harness'));
  assert.ok(!text.includes(`安装方式：${info.installSpec}，`));
});

test('all 204 curated plugins and all 1,581 skill repositories produce complete prompts', () => {
  assert.equal(curated.length, 204);
  assert.equal(skillRepos.length, 1581);
  for (const p of curated) {
    const info = installCommands[p.id];
    const text = prompts.pluginUsagePrompt(p, info);
    assert.equal(text, `当前插件：${p.repoUrl}，安装方式：${info.githubCommand}，介绍其功能以及如何使用`);
    assert.ok(!text.includes('undefined'), p.id);
  }
  for (const repo of skillRepos) {
    const href = `https://github.com/${repo.name}`;
    const usage = prompts.skillUsagePrompt(repo);
    const install = prompts.skillInstallPrompt(repo);
    assert.equal(usage, `当前 Skill 仓库：${href}，介绍其中的 Skill 功能以及如何在 DSH 中使用`);
    assert.equal(
      install,
      `当前 Skill 仓库：${href}，请阅读仓库 README 和其中的 SKILL.md，将适合的 Skill 安装到 DSH 可识别的 skills 目录（用户级 ~/.dsh/skills/<skill-name>/ 或当前项目 .dsh/skills/<skill-name>/，保留 SKILL.md 及所需附属文件），安装后介绍其功能以及如何使用`,
    );
    assert.ok(install.includes('<skill-name>'), 'literal placeholder stays for Agent to resolve');
    assert.ok(!install.includes(repo.name + '/SKILL.md'), 'does not guess a single skill directory from repo name');
  }
});

test('builders reject unsafe or mismatched URLs and missing commands with undefined', () => {
  assert.equal(prompts.pluginUsagePrompt({ repoUrl: '' }, { githubCommand: 'dsh plugin --profile web add x' }), undefined);
  assert.equal(prompts.pluginUsagePrompt({ repoUrl: 'javascript:alert(1)' }, { githubCommand: 'dsh plugin --profile web add x' }), undefined);
  assert.equal(prompts.pluginUsagePrompt({ repoUrl: 'https://github.com/a/b' }, undefined), undefined);
  assert.equal(prompts.pluginUsagePrompt({ repoUrl: 'https://github.com/a/b' }, { githubCommand: '   ' }), undefined);

  const badRepos = [
    { name: 'a/b', repoUrl: 'https://github.com/other/name' },
    { name: '../evil', repoUrl: 'https://github.com/../evil' },
    { name: 'a/b', repoUrl: 'https://evil.example.com/a/b' },
    { name: 'a/b', repoUrl: 'https://github.com/a/b/tree/main' },
  ];
  for (const repo of badRepos) {
    assert.equal(prompts.skillUsagePrompt(repo), undefined, repo.repoUrl);
    assert.equal(prompts.skillInstallPrompt(repo), undefined, repo.repoUrl);
  }
});

test('writePromptToClipboard binds clipboard receiver, never reads, and returns booleans', async () => {
  const calls = [];
  let reads = 0;
  const clipboard = {
    async writeText(text) {
      assert.equal(this, clipboard, 'receiver is clipboard so native method does not throw Illegal invocation');
      calls.push(text);
    },
    async readText() {
      reads += 1;
      return '';
    },
  };
  const ok = await withNavigator({ clipboard }, () => prompts.writePromptToClipboard('hello prompt'));
  assert.equal(ok, true);
  assert.deepEqual(calls, ['hello prompt']);
  assert.equal(reads, 0);

  const syncThrow = await withNavigator({ clipboard: { writeText() { throw new Error('sync failure'); } } },
    () => prompts.writePromptToClipboard('x'));
  assert.equal(syncThrow, false);

  const rejected = await withNavigator({ clipboard: { async writeText() { throw new Error('NotAllowedError'); } } },
    () => prompts.writePromptToClipboard('x'));
  assert.equal(rejected, false);

  assert.equal(await withNavigator({}, () => prompts.writePromptToClipboard('x')), false);
  assert.equal(await withNavigator({ clipboard: { writeText: 'nope' } }, () => prompts.writePromptToClipboard('x')), false);
  assert.equal(await withNavigator(undefined, () => prompts.writePromptToClipboard('x')), false);
});
