#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const mode = process.env.FAKE_AGY_MODE ?? 'normal';
const args = process.argv.slice(2);
if (process.env.FAKE_AGY_ARGS) writeFileSync(process.env.FAKE_AGY_ARGS, JSON.stringify(args));
const conversationIndex = args.indexOf('--conversation');
const requested = conversationIndex >= 0 ? args[conversationIndex + 1] : null;
const conversationId = requested ?? 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const logIndex = args.indexOf('--log-file');
const logPath = logIndex >= 0 ? args[logIndex + 1] : null;
const emit = (value: Record<string, unknown>, split = false) => {
  const text = `${JSON.stringify(value)}\n`;
  if (split) {
    process.stdout.write(text.slice(0, 13));
    process.stdout.write(text.slice(13));
  } else process.stdout.write(text);
};
if (logPath) {
  let content = `I0528 13:36:23 1 printmode.go:130] Print mode: conversation=${conversationId}, sending message\n`;
  if (mode === 'empty') {
    const appData = path.join(path.dirname(logPath), 'app-data');
    content += `I0630 14:19:40 1 common.go:156] CLI app data directory: ${appData}\n`;
    const transcript = path.join(appData, 'brain', conversationId, '.system_generated', 'logs', 'transcript.jsonl');
    mkdirSync(path.dirname(transcript), { recursive: true });
    writeFileSync(transcript, [
      JSON.stringify({ type: 'USER_INPUT', content: 'old' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', content: 'old answer' }),
      JSON.stringify({ type: 'USER_INPUT', content: 'current' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', content: 'Recovered current answer' }),
    ].join('\n') + '\n');
  }
  writeFileSync(logPath, content);
}
if (mode === 'resume-reject' && requested) {
  emit({ event: 'result', result: { conversation_id: requested, status: 'ERROR', error: `conversation "${requested}" not found` } });
  process.stdout.end();
} else if (mode === 'empty' || mode === 'empty-no-transcript') {
  process.stdout.end();
} else if (mode === 'plain') {
  process.stdout.write('Plain answer\n');
  process.stdout.end();
} else if (mode === 'hang') {
  setInterval(() => undefined, 1000);
} else {
  emit({ event: 'init', conversation_id: conversationId, init: { model: 'antigravity-test' } }, true);
  if (mode === 'burst') {
    for (let index = 0; index < 400; index += 1) {
      emit({ event: 'step_update', step_update: { step_index: index, state: 'DONE', step_type: 'tool', tool_name: 'read_file', tool_info: { output: 'ok' } } });
    }
  } else if (mode === 'wait-cancel') {
    setInterval(() => undefined, 1000);
  } else if (mode === 'oversized') {
    emit({ event: 'step_update', step_update: { step_index: 0, step_type: 'agent_response', state: 'ACTIVE', text_delta: 'x'.repeat(200) } });
    emit({ event: 'step_update', step_update: { step_index: 1, step_type: 'agent_response', state: 'DONE', text_delta: 'Recovered after oversized event' } });
  } else {
    emit({ event: 'step_update', step_update: { step_index: 0, state: 'ACTIVE', step_type: 'tool', tool_name: 'read_file', tool_info: { parameters: { AbsolutePath: '/synthetic/a.ts' } } } });
    emit({ event: 'step_update', step_update: { step_index: 0, state: 'ACTIVE', step_type: 'tool', tool_name: 'read_file' } });
    emit({ event: 'step_update', step_update: { step_index: 0, state: mode === 'tool-error' ? 'ERROR' : 'DONE', step_type: 'tool', tool_name: 'read_file', tool_info: { output: 'PASS secret-value', ...(mode === 'tool-error' ? { error: { type: 'TOOL_ERROR', message: 'synthetic failure' } } : {}) } } });
    emit({ event: 'step_update', step_update: { step_index: 0, state: 'DONE', step_type: 'tool', tool_name: 'read_file', tool_info: { output: 'duplicate' } } });
    emit({ event: 'step_update', step_update: { step_index: 1, step_type: 'agent_response', state: 'ACTIVE', text_delta: 'Implemented', usage: { input_tokens: 10, output_tokens: 2 } } });
    emit({ event: 'step_update', step_update: { step_index: 1, step_type: 'agent_response', state: 'DONE', text_delta: ' by fake Antigravity', usage: { input_tokens: 10, output_tokens: 2 } } });
  }
  const finish = () => {
    const release = process.env.FAKE_PROVIDER_RELEASE_FILE;
    if (release && !existsSync(release)) {
      setTimeout(finish, 5);
      return;
    }
    emit({ event: 'result', result: { conversation_id: conversationId, status: 'SUCCESS', response: 'Implemented by fake Antigravity' } });
    process.stdout.end();
  };
  finish();
}
