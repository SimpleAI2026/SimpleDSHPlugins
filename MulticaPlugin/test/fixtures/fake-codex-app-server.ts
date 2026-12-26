#!/usr/bin/env node
import { appendFileSync, existsSync } from 'node:fs';
import readline from 'node:readline';

const mode = process.env.FAKE_CODEX_MODE ?? 'normal';
const log = process.env.FAKE_CODEX_LOG;
const send = (value: Record<string, unknown>, split = false) => {
  const text = `${JSON.stringify(value)}\n`;
  if (split) {
    process.stdout.write(text.slice(0, 11));
    process.stdout.write(text.slice(11));
  } else process.stdout.write(text);
};
const respond = (id: number, result: unknown) => send({ jsonrpc: '2.0', id, result });
const notify = (method: string, params: Record<string, unknown>) => send({ jsonrpc: '2.0', method, params });
const complete = (status = 'completed') => {
  notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status, ...(status === 'failed' ? { error: { message: 'Synthetic Codex failure' } } : {}) } });
};
const finishTurn = () => {
  const release = process.env.FAKE_PROVIDER_RELEASE_FILE;
  if (release && !existsSync(release)) {
    setTimeout(finishTurn, 5);
    return;
  }
  notify('item/started', { threadId: 'thread-1', turnId: 'turn-1', item: { id: 'call-1', type: 'commandExecution', command: 'echo fixture' } });
  notify('item/agentMessage/delta', { threadId: 'thread-1', turnId: 'turn-1', itemId: 'message-1', delta: 'Implemented' });
  notify('item/completed', { threadId: 'thread-1', turnId: 'turn-1', item: { id: 'call-1', type: 'commandExecution', aggregatedOutput: 'PASS secret-value', exitCode: 0 } });
  notify('item/completed', { threadId: 'thread-1', turnId: 'turn-1', item: { id: 'message-1', type: 'agentMessage', phase: 'final_answer', content: [{ type: 'text', text: 'Implemented by fake Codex' }] } });
  notify('thread/tokenUsage/updated', { threadId: 'thread-1', turnId: 'turn-1', tokenUsage: { total: { inputTokens: 12, outputTokens: 3 }, last: { inputTokens: 12, outputTokens: 3 } } });
  notify('future/notification', { threadId: 'thread-1', value: 1 });
  complete();
};
const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  const frame = JSON.parse(line);
  if (log) appendFileSync(log, `${line}\n`);
  if (frame.id === 99 && frame.result) {
    finishTurn();
    return;
  }
  if (frame.id === 99 && frame.error) {
    complete('failed');
    return;
  }
  if (frame.id === undefined || !frame.method) return;
  const { id, method, params = {} } = frame;
  if (method === 'initialize') {
    if (mode === 'timeout') return;
    if (mode === 'crash') {
      process.stderr.write('synthetic codex crash\n');
      process.exit(2);
    }
    respond(id, { protocolVersion: '2026-01-01', serverInfo: { name: 'fake-codex', version: '1.0.0' } });
    return;
  }
  if (method === 'thread/resume') {
    if (mode === 'resume-reject') {
      send({ jsonrpc: '2.0', id, error: { code: -32000, message: 'Thread not found' } });
      return;
    }
    respond(id, { thread: { id: params.threadId } });
    return;
  }
  if (method === 'thread/start') {
    respond(id, { thread: { id: 'thread-1' } });
    return;
  }
  if (method === 'turn/start') {
    respond(id, { turn: { id: 'turn-1' } });
    notify('turn/started', { threadId: 'thread-1', turn: { id: 'turn-1' } });
    if (mode === 'empty') {
      complete();
      return;
    }
    if (mode === 'wait-steer' || mode === 'wait-interrupt') return;
    if (mode === 'out-of-order') {
      finishTurn();
      setTimeout(() => respond(id, { turn: { id: 'turn-1' } }), 10);
      return;
    }
    if (mode === 'approval') {
      send({ jsonrpc: '2.0', id: 99, method: 'item/commandExecution/requestApproval', params: { command: 'echo fixture' } });
      return;
    }
    if (mode === 'unknown-request') {
      send({ jsonrpc: '2.0', id: 99, method: 'future/request', params: {} });
      return;
    }
    finishTurn();
    return;
  }
  if (method === 'turn/steer') {
    if (params.expectedTurnId !== 'turn-1') {
      send({ jsonrpc: '2.0', id, error: { code: -32001, message: 'Turn mismatch' } });
      return;
    }
    respond(id, { accepted: true });
    if (mode === 'wait-steer') finishTurn();
    return;
  }
  if (method === 'turn/interrupt') {
    respond(id, { interrupted: true });
    complete('cancelled');
    return;
  }
  send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown method ${method}` } });
});
lines.on('close', () => process.exitCode = 0);
