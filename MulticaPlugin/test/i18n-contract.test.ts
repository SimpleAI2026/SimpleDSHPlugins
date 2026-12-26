import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createContext, Script } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { buildArtifacts } from '../scripts/build.mjs';
import { placeholdersOf } from '../src/client/app/locale.ts';

const require = createRequire(import.meta.url);
const zh = JSON.parse(readFileSync('locale/zh-CN.json', 'utf8')) as Record<string, string>;
const en = JSON.parse(readFileSync('locale/en.json', 'utf8')) as Record<string, string>;

function sourceFiles(dir: string): string[] {
  const result: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = `${dir}/${name}`;
    if (statSync(full).isDirectory()) result.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(full)) result.push(full);
  }
  return result;
}

const ALLOWED_TEXT = new Set(['Multica', 'English', '中文', '· Multica', 'MUL-123', 'Markdown']);

test('zh-CN and en dictionaries have identical keys and interpolation placeholders', () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) {
    assert.equal(placeholdersOf(zh[key]!).join(','), placeholdersOf(en[key]!).join(','), `placeholder mismatch for ${key}`);
    assert.ok(zh[key]!.trim().length > 0 && en[key]!.trim().length > 0, `empty locale value: ${key}`);
  }
  for (const key of Object.keys(en).filter((key) => key.endsWith('_one'))) {
    assert.ok((key.replace(/_one$/, '_other')) in en, `missing _other for ${key}`);
  }
});

test('client and overlays contain no hardcoded English JSX copy or per-locale copy ternaries', () => {
  assert.equal(existsSync('src/client/app/team-copy.ts'), false, 'legacy team-copy.ts must be removed');
  const offenders: string[] = [];
  for (const file of [...sourceFiles('src/client'), ...sourceFiles('overlays')]) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /locale === ['"]zh(?:-CN)?['"]\s*\?/, `per-locale copy ternary in ${file}`);
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const report = (node: ts.Node, value: string, kind: string) => {
      const normalized = value.replace(/\s+/g, ' ').trim();
      if (!/[A-Za-z]{2,}/.test(normalized)) return;
      if (ALLOWED_TEXT.has(normalized)) return;
      offenders.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${kind}=${normalized}`);
    };
    function visit(node: ts.Node): void {
      if (ts.isJsxText(node)) report(node, node.getText(source), 'text');
      if (ts.isJsxAttribute(node)) {
        const initializer = node.initializer;
        if (['aria-label', 'placeholder', 'title', 'alt'].includes(node.name.getText(source)) && initializer && ts.isStringLiteral(initializer)) report(node, initializer.text, node.name.getText(source));
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteral(node.expression)) report(node, node.expression.text, 'expr');
      if ((ts.isParameter(node) || ts.isBindingElement(node)) && node.initializer && ts.isStringLiteral(node.initializer) && /^(?:closeLabel|dismissLabel|defaultLabel|ariaLabel)$/.test(node.name.getText(source))) {
        report(node.initializer, node.initializer.text, 'default');
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(offenders, []);
});

test('built Client declares locale injection and locale namespace on slots', async () => {
  const artifacts = await buildArtifacts({ write: false });
  let factory: any;
  const dom = new JSDOM('<html><body></body></html>', { url: 'http://localhost/' });
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = { load: (registration: { factory: unknown }) => { factory = registration.factory; } };
  const sandbox = createContext({ window: dom.window, document: dom.window.document, console, setTimeout, clearTimeout });
  new Script(artifacts.clientCode).runInContext(sandbox);
  dom.window.close();
  const registrations: Array<Record<string, unknown>> = [];
  const client = factory((id: string) => {
    if (id === 'react') return require('react');
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    if (id === 'react-dom/client') return require('react-dom/client');
    throw new Error(`Unexpected external ${id}`);
  });
  assert.ok(client.inject.includes('locale'));
  client.apply({
    slots: { inject: (_name: string, setup: () => unknown) => { setup(); }, register: (registration: Record<string, unknown>) => { registrations.push(registration); return () => {}; } },
    get: () => undefined,
    effect: (setup: () => unknown) => { setup(); },
  });
  assert.ok(registrations.filter((item) => item.name === 'main' || item.name === 'tool.call.toolview').every((item) => item.locale === 'multica'));
});


test('TEST-26 locale placeholders support both interpolation syntaxes', () => {
  assert.deepEqual(placeholdersOf('{{first}} {second}'), ['first', 'second']);
});

test('TEST-26b dynamic notification, reason and error keys exist in both dictionaries', () => {
  const required = [
    ...['comments', 'mentions', 'assignments', 'status_changes', 'properties', 'agent_failures', 'blockers_done'].map((key) => `inbox.preference.${key}`),
    ...['new_comment', 'mentioned', 'issue_assigned', 'status_changed', 'priority_changed', 'blockers_done', 'task_failed', 'issue_snoozed'].map((key) => `inbox.type.${key}`),
    ...['runtime_unavailable', 'agent_unavailable', 'squad_member_unavailable'].map((key) => `run.outcome.reason.${key}`),
    ...['workspace_not_found', 'workspace_slug_conflict', 'agent_name_exists', 'reasoning_effort_unavailable', 'invalid_workdir', 'runtime_unavailable', 'squad_name_exists', 'squad_member_unavailable', 'run_cancellation_pending', 'run_active', 'process_cleanup_unconfirmed', 'issue_terminal'].map((key) => `error.code.${key}`),
  ];
  for (const key of required) {
    assert.ok(Object.hasOwn(zh, key), `zh-CN missing ${key}`);
    assert.ok(Object.hasOwn(en, key), `en missing ${key}`);
  }
});
