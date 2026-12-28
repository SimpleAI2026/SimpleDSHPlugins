#!/usr/bin/env node
import { existsSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import readline from 'node:readline';

if (process.argv.includes('--version')) {
  process.stdout.write('fake-bridge-claude 1.0.0\n');
  process.exit(0);
}
if (process.argv.includes('--help')) {
  process.stdout.write('--output-format stream-json --input-format stream-json --resume --models\n');
  process.exit(0);
}
if (process.argv.includes('--models')) {
  process.stdout.write(`${JSON.stringify(['synthetic-test-model'])}\n`);
  process.exit(0);
}
if (process.env.FAKE_CLAUDE_LOG) writeFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(process.argv.slice(2)));

const emit = (value: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(value)}\n`);
const sessionId = `synthetic-${process.env.FAKE_AGENT_ROLE ?? 'member'}-session`;
let finished = false;

function finish(result: string) {
  if (finished) return;
  const release = process.env.FAKE_PROVIDER_RELEASE_FILE;
  if (release && !existsSync(release)) {
    setTimeout(() => finish(result), 20);
    return;
  }
  finished = true;
  emit({ type: 'result', subtype: 'success', is_error: false, terminal_reason: 'completed', result, session_id: sessionId });
  process.stdout.end();
}

function delegate(): Promise<string> {
  return new Promise((resolve, reject) => {
    const socketPath = process.env.DSH_MULTICA_BRIDGE_SOCKET;
    const token = process.env.DSH_MULTICA_BRIDGE_TOKEN;
    const runId = process.env.DSH_MULTICA_RUN_ID;
    const workspaceId = process.env.DSH_MULTICA_WORKSPACE_ID;
    if (!socketPath || !token || !runId || !workspaceId || !process.env.FAKE_DELEGATE_AGENT_ID) {
      reject(new Error('Synthetic bridge environment is incomplete'));
      return;
    }
    const socket = createConnection(socketPath);
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('connect', () => {
      socket.write(`${JSON.stringify({
        version: 1,
        requestId: crypto.randomUUID(),
        runId,
        workspaceId,
        token,
        action: 'squad.delegate',
        payload: { issueId: process.env.DSH_MULTICA_ISSUE_ID, agentId: process.env.FAKE_DELEGATE_AGENT_ID, prompt: 'Complete the delegated synthetic review.' },
      })}\n`);
    });
    socket.on('data', (chunk: string) => { buffer += chunk; });
    socket.on('end', () => {
      const response = JSON.parse(buffer.trim()) as { ok: boolean; result?: { runId: string }; error?: { message: string } };
      if (response.ok && response.result) resolve(response.result.runId);
      else reject(new Error(response.error?.message ?? 'Synthetic delegation failed'));
    });
    socket.on('error', reject);
  });
}

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  const frame = JSON.parse(line) as { type: string; request_id?: string; request?: { subtype?: string } };
  if (frame.type === 'control_request' && frame.request?.subtype === 'interrupt') {
    emit({ type: 'control_response', response: { subtype: 'success', request_id: frame.request_id } });
    return;
  }
  if (frame.type === 'control_request' && frame.request?.subtype === 'list_models') {
    emit({
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: frame.request_id,
        response: {
          models: [
            { value: 'default', resolvedModel: 'synthetic-test-model', displayName: 'Default', disabled: false, supportsEffort: false },
            { value: 'synthetic-test-model', resolvedModel: 'synthetic-test-model', displayName: 'Synthetic Test', supportsEffort: false },
          ],
        },
      },
    });
    process.stdout.end(() => process.exit(0));
    return;
  }
  if (frame.type !== 'user') return;
  void (async () => {
    emit({ type: 'system', subtype: 'init', session_id: sessionId, model: 'synthetic-test-model' });
    if (process.env.FAKE_AGENT_ROLE === 'leader') {
      const delegatedRunId = await delegate();
      emit({
        type: 'assistant', session_id: sessionId,
        message: { id: crypto.randomUUID(), model: 'synthetic-test-model', usage: { input_tokens: 3, output_tokens: 2 }, content: [{ type: 'text', text: `Delegated ${delegatedRunId}` }] },
      });
      finish('Leader delegated synthetic work');
    } else {
      emit({
        type: 'assistant', session_id: sessionId,
        message: { id: crypto.randomUUID(), model: 'synthetic-test-model', usage: { input_tokens: 4, output_tokens: 2 }, content: [{ type: 'text', text: 'Member completed delegated work' }] },
      });
      finish('Member completed delegated work');
    }
  })().catch((cause) => {
    emit({ type: 'result', is_error: true, terminal_reason: 'failed', result: cause instanceof Error ? cause.message : String(cause), session_id: sessionId });
    process.stdout.end();
  });
});
