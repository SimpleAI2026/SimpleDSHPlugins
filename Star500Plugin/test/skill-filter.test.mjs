import test from 'node:test';
import assert from 'node:assert/strict';
import snapshot from '../src/data/skill-repositories.json' with { type: 'json' };
import skillTopics from '../src/data/skill-topics.json' with { type: 'json' };
import { ALL_TAGS as ALL_SKILL_TAGS, filterRepositories as filterSkillRepositories, indexRepositories, searchTagOptions as searchSkillTagOptions,
  repositoryHref as skillRepoHref, UNTAGGED_REPOS as UNTAGGED_SKILL_REPOS } from '../src/client/repositoryFilter.ts';

const indexSkillRepositories = (rows) => indexRepositories(rows, skillTopics);

test('Skill external links are limited to the exact HTTPS GitHub repository root', () => {
  const name = 'Owner/Repo.js';
  const repoUrl = 'https://github.com/Owner/Repo.js';
  assert.equal(skillRepoHref({ name, repoUrl }), repoUrl);
  for (const url of ['javascript:;', 'http://github.com/Owner/Repo.js', 'https://github.com.evil.example/Owner/Repo.js',
    'https://evil@github.com/Owner/Repo.js', repoUrl + '?', repoUrl + '#', repoUrl + '/tree/main', repoUrl + '\n']) {
    assert.equal(skillRepoHref({ name, repoUrl: url }), '', url);
  }
  for (const invalid of ['Owner/..', 'Owner/.', 'Owner/Repo.js\n', 'Owner/dir/Repo.js', '-invalid/Repo.js']) {
    assert.equal(skillRepoHref({ name: invalid, repoUrl: `https://github.com/${invalid}` }), '', invalid);
  }
});

const repo = (rank, name, tags, description = '') => ({ id: `skill-repo:${name.toLowerCase()}`, rank, name, tags, description,
  stars: 1100 - rank, skillCount: 1, repoUrl: `https://github.com/${name}` });

test('topic index merges exact aliases, counts a repository once and keeps unmatched tags out of 无标签', () => {
  const index = indexSkillRepositories([
    repo(5, 'Beta/OnlyServer', ['mcp-server']),
    repo(3, 'Beta/Bridge', ['mcp', 'mcp-server', 'model-context-protocol']),
    repo(6, 'Beta/Other', ['not-a-mcp-server', 'untagged']),
    repo(8, 'Beta/Empty', []),
    repo(2, 'Alpha/Mixed', [' MCP ', 'mcp', 'workflow']),
  ]);
  assert.deepEqual(index.tags, [
    { key: 'mcp', label: 'MCP', count: 3 },
    { key: 'automation', label: '流程自动化', count: 1 },
  ]);
  const ranks = (tag) => filterSkillRepositories(index, tag, '').map(({ rank }) => rank);
  assert.deepEqual(ranks(ALL_SKILL_TAGS), [2, 3, 5, 6, 8]);
  assert.deepEqual(ranks({ kind: 'tag', key: 'mcp' }), [2, 3, 5]);
  assert.deepEqual(ranks({ kind: 'tag', key: 'mcp-server' }), []);
  assert.deepEqual(ranks({ kind: 'tag', key: 'untagged' }), []);
  assert.deepEqual(ranks(UNTAGGED_SKILL_REPOS), [8]);
  assert.deepEqual(searchSkillTagOptions(index, ' MCP-SERV ').map(({ key }) => key), ['mcp']);
  assert.deepEqual(searchSkillTagOptions(index, '自动化').map(({ key }) => key), ['automation']);
});

test('repository name/description search intersects the selected tag, not tag names or missing-field copy', () => {
  const index = indexSkillRepositories([
    repo(1, 'First/Repo', ['workflow'], 'indexing code'), repo(2, 'Second/Index', ['git']), repo(3, 'Third/Empty', ['workflow-automation']),
  ]);
  const ranks = (tag, keyword) => filterSkillRepositories(index, tag, keyword).map(({ rank }) => rank);
  assert.deepEqual(ranks(ALL_SKILL_TAGS, ' INDEX '), [1, 2]);
  assert.deepEqual(ranks({ kind: 'tag', key: 'automation' }, ' INDEX '), [1]);
  assert.deepEqual(ranks({ kind: 'tag', key: 'git' }, 'indexing code'), []);
  assert.deepEqual(ranks(ALL_SKILL_TAGS, '暂无简介'), []);
  assert.deepEqual(ranks(ALL_SKILL_TAGS, 'workflow'), []);
  assert.equal(index.tags.find(({ key }) => key === 'automation').count, 2, 'topic count is independent from the search');
});

test('all published topics find real repositories without dropping any original rows', () => {
  const index = indexSkillRepositories(snapshot.repositories);
  assert.equal(index.tags.length, 100);
  assert.equal(filterSkillRepositories(index, ALL_SKILL_TAGS, '').length, 1581);
  assert.equal(filterSkillRepositories(index, UNTAGGED_SKILL_REPOS, '').length, 432);
  assert.equal(filterSkillRepositories(index, UNTAGGED_SKILL_REPOS, 'chinese-independent-developer').length, 0);
  assert.equal(filterSkillRepositories(index, ALL_SKILL_TAGS, '1c7/chinese-independent-developer').length, 1);
  assert.equal(searchSkillTagOptions(index, 'deno').find(({ key }) => key === 'nodejs').label, 'Node.js、Bun 与 Deno');
  assert.equal(searchSkillTagOptions(index, 'Node.js').some(({ key }) => key === 'nodejs'), true);
  assert.equal(searchSkillTagOptions(index, 'gpt').find(({ key }) => key === 'chatgpt').label, 'GPT 与 ChatGPT');
  for (const { key, count } of index.tags) {
    const results = filterSkillRepositories(index, { kind: 'tag', key }, '');
    assert.ok(results.length > 0, key);
    assert.equal(results.length, count, key);
    assert.ok(results.every(({ rank }, i) => !i || rank > results[i - 1].rank), key);
  }
});
