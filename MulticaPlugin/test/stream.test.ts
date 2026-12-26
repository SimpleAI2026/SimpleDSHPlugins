import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boundProviderEvent, normalizeProviderEvent } from '../src/host/agent/normalize.ts';
import { FileRawLog, readBoundedLines, readJsonLines, runLogPath, type BoundedLine } from '../src/host/agent/stream.ts';
import { redactText } from '../src/host/secrets.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

function temp(t: TestContext): string {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-stream-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('JSONL readers join half lines, handle CRLF, and preserve later valid events', async () => {
  const source = Readable.from([
    Buffer.from('{"type":"message","con'),
    Buffer.from('tent":"first"}\r\n{"type":"message","content":"sec'),
    Buffer.from('ond"}\n'),
  ]);
  const values = [];
  for await (const item of readJsonLines(source, { maxLineBytes: 128 })) values.push(item.value);
  assert.deepEqual(values, [
    { type: 'message', content: 'first' },
    { type: 'message', content: 'second' },
  ]);
});

test('oversized and malformed JSON become diagnostics without losing subsequent events', async () => {
  const oversized = JSON.stringify({ type: 'message', content: 'x'.repeat(300) });
  const source = Readable.from([`${oversized}\nnot-json\n{"type":"message","content":"survived"}\n`]);
  const items = [];
  for await (const item of readJsonLines(source, { maxLineBytes: 64 })) items.push(item);
  assert.equal(items.length, 3);
  assert.equal(items[0]?.line.truncated, true);
  assert.ok(items[0]!.line.omittedBytes > 200);
  assert.equal((items[0]?.value as { providerType: string }).providerType, 'truncated-json');
  assert.equal((items[1]?.value as { providerType: string }).providerType, 'invalid-json');
  assert.deepEqual(items[2]?.value, { type: 'message', content: 'survived' });
});

test('line delivery applies backpressure and never overlaps raw-log writes', async () => {
  let produced = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let appends = 0;
  let active = 0;
  let maxActive = 0;
  async function* chunks() {
    for (let index = 0; index < 1000; index += 1) {
      produced += 1;
      yield `${JSON.stringify({ type: 'message', content: `event-${index}` })}\n`;
    }
  }
  const rawLog = {
    async append() {
      appends += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      if (appends === 1) await gate;
      active -= 1;
    },
    async close() {},
  };
  const iterator = readBoundedLines(Readable.from(chunks()), { maxLineBytes: 128, rawLog })[Symbol.asyncIterator]();
  const first = iterator.next();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(produced <= 4, `producer ran ahead to ${produced} chunks`);
  release();
  await first;
  let count = 1;
  while (!(await iterator.next()).done) count += 1;
  assert.equal(count, 1000);
  assert.equal(appends, 1000);
  assert.equal(maxActive, 1);
});

test('raw logs are redacted, truncated, and bounded without blocking event delivery', async (t) => {
  const stateDir = temp(t);
  mkdirSync(path.join(stateDir, 'run-logs'), { recursive: true });
  const filePath = runLogPath(stateDir, 'run_123');
  const log = new FileRawLog(filePath, { maxBytes: 256 });
  const source = Readable.from([
    `${JSON.stringify({ type: 'message', content: 'secret-value' })}\n`,
    `${JSON.stringify({ type: 'message', content: 'z'.repeat(100) })}\n`,
    `${JSON.stringify({ type: 'message', content: 'another-secret-value' })}\n`,
  ]);
  const lines: BoundedLine[] = [];
  for await (const line of readBoundedLines(source, {
    maxLineBytes: 48,
    redact: (text) => redactText(text, ['secret-value']),
    rawLog: log,
  })) lines.push(line);
  await log.close();
  assert.equal(lines.length, 3);
  assert.equal(lines[0]?.text.includes('secret-value'), false);
  assert.equal(lines[0]?.text.includes('[REDACTED]'), true);
  const persisted = readFileSync(filePath, 'utf8');
  assert.equal(persisted.includes('secret-value'), false);
  assert.ok(log.stats().writtenBytes <= 256);
  assert.ok(log.stats().droppedBytes > 0);
  assert.throws(() => runLogPath(stateDir, '../outside'), /Invalid Run ID/);
});

test('provider event normalization redacts secrets and enforces the persisted byte budget', () => {
  const normalized = normalizeProviderEvent({
    type: 'tool_result', callId: 'call-1', tool: 'Bash', output: `prefix secret-value ${'output'.repeat(200)}`,
  }, { maxBytes: 180, secrets: ['secret-value'] });
  assert.equal(normalized.truncated, true);
  assert.ok(normalized.omittedBytes > 0);
  assert.ok(Buffer.byteLength(JSON.stringify(normalized.event)) <= 180);
  assert.equal(JSON.stringify(normalized.event).includes('secret-value'), false);
  assert.equal(normalized.event.type, 'tool_result');
  assert.equal(normalized.event.callId, 'call-1');

  const small = boundProviderEvent({ type: 'message', content: 'small', delta: false }, 180);
  assert.deepEqual(small, { event: { type: 'message', content: 'small', delta: false }, truncated: false, omittedBytes: 0 });
  const unknown = boundProviderEvent({ type: 'unknown', providerType: 'future', raw: { values: ['x'.repeat(1000)] } }, 96);
  assert.equal(unknown.truncated, true);
  assert.ok(Buffer.byteLength(JSON.stringify(unknown.event)) <= 96);
});
