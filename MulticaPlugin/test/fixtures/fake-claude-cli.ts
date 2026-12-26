#!/usr/bin/env node
import { existsSync, writeFileSync } from 'node:fs';
import readline from 'node:readline';

const mode = process.env.FAKE_CLAUDE_MODE ?? 'normal';
if (process.env.FAKE_CLAUDE_LOG) writeFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(process.argv.slice(2)));
const sessionId = 'claude-session-1';
if (process.argv.includes('--version')) {
  process.stdout.write('fake-claude 1.0.0\n');
  process.exit(0);
}
if (process.argv.includes('--help')) {
  process.stdout.write('--output-format stream-json --input-format stream-json --resume --models\n');
  process.exit(0);
}
if (process.argv.includes('--models')) {
  process.stdout.write(JSON.stringify(['synthetic-test-model']) + '\n');
  process.exit(0);
}
let finished = false;
let sawControlReply = false;
const emit = (value: Record<string, unknown>, split = false) => {
  const text = `${JSON.stringify(value)}\n`;
  if (split) {
    process.stdout.write(text.slice(0, 17));
    process.stdout.write(text.slice(17));
  } else process.stdout.write(text);
};
const finish = (result = 'Implemented by fake Claude') => {
  if (finished) return;
  const release = process.env.FAKE_PROVIDER_RELEASE_FILE;
  if (release && !existsSync(release)) {
    setTimeout(() => finish(result), 5);
    return;
  }
  finished = true;
  emit({ type: 'result', subtype: 'success', is_error: false, terminal_reason: 'completed', result, session_id: sessionId });
  process.stdout.end();
};
if (mode === 'burst') {
  for (let index = 0; index < 512; index += 1) emit({ type: 'system', subtype: 'status', status: 'working', session_id: sessionId });
}
const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  const frame = JSON.parse(line);
  if (frame.type === 'control_response') {
    sawControlReply = frame.response?.subtype === 'success';
    finish('Control response accepted');
    return;
  }
  if (frame.type === 'control_request' && frame.request?.subtype === 'interrupt') {
    emit({ type: 'control_response', response: { subtype: 'success', request_id: frame.request_id } });
    return;
  }
  if (frame.type !== 'user') return;
  if (mode === 'wait-steer' && finished === false && frame.message?.content?.[0]?.text === 'Use the fallback') {
    emit({ type: 'command_lifecycle', command_uuid: frame.uuid, state: 'started', session_id: sessionId });
    finish('Steering accepted');
    return;
  }
  if (mode === 'empty') {
    lines.close();
    process.stdin.pause();
    process.stdout.end(() => process.exit(0));
    return;
  }
  emit({ type: 'system', subtype: 'init', session_id: sessionId, model: 'claude-test' }, true);
  emit({ type: 'future_event', value: 1 });
  if (mode === 'error' || (mode === 'resume-reject' && process.argv.includes('--resume'))) {
    emit({ type: 'result', is_error: true, terminal_reason: 'failed', result: mode === 'resume-reject' ? 'No conversation found' : 'authentication failed', session_id: sessionId });
    process.stdout.end();
    return;
  }
  if (mode === 'control') {
    emit({ type: 'control_request', request_id: 'control-1', request: { subtype: 'hook_callback', input: {} } });
    return;
  }
  if (mode === 'interrupt' || mode === 'no-ack') return;
  emit({
    type: 'assistant', session_id: sessionId,
    message: {
      id: 'message-1', model: 'claude-test', usage: { input_tokens: 10, output_tokens: 2 },
      content: [{ type: 'text', text: 'Working' }, { type: 'tool_use', id: 'tool-1', name: 'Bash', input: { command: 'echo fixture' } }],
    },
  });
  emit({ type: 'user', session_id: sessionId, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'PASS secret-value', is_error: false }] } });
  if (mode !== 'wait-steer') finish();
});
lines.on('close', () => {
  if (mode === 'control' && !sawControlReply) process.exitCode = 3;
});
