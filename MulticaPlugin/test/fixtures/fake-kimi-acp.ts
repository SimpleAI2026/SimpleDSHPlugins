#!/usr/bin/env node
// @ts-nocheck
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const self = String(process.argv[1]);
const configPath = `${self}.config.json`;
const logPath = `${self}.rpc.jsonl`;
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};

if (process.argv[2] === '--version') {
  if (config.failVersion) {
    process.stderr.write('version check failed\n');
    process.exit(4);
  }
  process.stdout.write(config.versionText || 'kimi 0.33.0\n');
  process.exit(0);
}
if (process.argv[2] !== 'acp') {
  process.stderr.write(`unexpected args: ${process.argv.slice(2).join(' ')}\n`);
  process.exit(9);
}
writeFileSync(`${self}.argv.json`, JSON.stringify(process.argv.slice(2)));
if (config.failAcpLaunch) {
  process.stderr.write(config.failAcpStderr || 'RuntimeError: No LLM provider configured\n');
  process.exit(7);
}

function record(dir, msg) {
  appendFileSync(logPath, `${JSON.stringify({ dir, msg })}\n`);
}
function send(msg) {
  record('out', msg);
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}
function notify(method, params) {
  send({ jsonrpc: '2.0', method, params });
}
function respond(id, result) {
  send({ jsonrpc: '2.0', id, result: result === undefined ? {} : result });
}
function respondError(id, error) {
  send({ jsonrpc: '2.0', id, error });
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const sessionId = config.sessionId || 'ses-fake-1';
let activeSessionId = sessionId;
const modelsBlock = Object.prototype.hasOwnProperty.call(config, 'modelsBlock') ? config.modelsBlock : {
  currentModelId: 'kimi-code/k3',
  availableModels: [
    { modelId: 'kimi-code/k3', name: 'K3' },
    { modelId: 'kimi-code/kimi-for-coding', name: 'K2.7 Coding' },
  ],
};
let currentModelId = modelsBlock?.currentModelId || (Array.isArray(config.configOptions) ? (config.configOptions.find((o) => o.id === 'model')?.currentValue || '') : '');
let thinkingValue = 'low';
let promptResponded = false;
let promptMessageId = null;
let grandchild = null;
const deferredResponses = [];

if (config.spawnGrandchild) {
  grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  writeFileSync(`${self}.grandchild.pid`, String(grandchild.pid));
}

function emitModelEvents(updateList) {
  for (const item of updateList) {
    notify('session/update', { sessionId: activeSessionId, update: item });
  }
}

function buildNormalUpdates(mode) {
  if (mode === 'empty') return [];
  if (mode === 'deliverable') {
    return [
      { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Let me inspect the repository first. ' } },
      { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Need to list files' } },
      { sessionUpdate: 'tool_call', toolCallId: 'tc-1', title: 'Read file: /tmp/a.ts', kind: 'read', rawInput: { path: '/tmp/a.ts' } },
      { sessionUpdate: 'tool_call', toolCallId: 'tc-2', title: 'Run command: ls', kind: 'execute', content: [{ type: 'content', content: { type: 'text', text: 'ls -la' } }] },
      { sessionUpdate: 'tool_call_update', toolCallId: 'tc-2', status: 'in_progress', content: [{ type: 'content', content: { type: 'text', text: '{"command":"l' } }] },
      { sessionUpdate: 'tool_call_update', toolCallId: 'tc-2', status: 'completed', rawInput: { command: 'ls -la' }, content: [{ type: 'content', content: { type: 'text', text: 'file.txt' } }] },
      { sessionUpdate: 'tool_call_update', toolCallId: 'tc-3', status: 'failed', title: 'Edit: /tmp/b.ts', rawOutput: 'permission denied' },
      { sessionUpdate: 'usage_update', used: 12345, size: 200000 },
      { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Final ' } },
      { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'answer' } },
    ];
  }
  return [
    { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking briefly' } },
    { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Done.' } },
  ];
}

async function handlePrompt(msg) {
  const mode = config.mode || 'normal';
  if (mode === 'half-line') {
    const good = JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Half line works' } } } });
    process.stdout.write(good.slice(0, 37));
    await sleep(30);
    process.stdout.write(`${good.slice(37)}\n`);
    process.stdout.write('{broken json line\n');
    send({ jsonrpc: '2.0', method: 'kimi/custom_notification', params: { value: 1 } });
    respond(msg.id, { stopReason: 'end_turn' });
    return;
  }
  if (mode === 'permission') {
    const permId = config.permissionRequestId || 'perm-server-1';
    send({
      jsonrpc: '2.0',
      id: permId,
      method: 'session/request_permission',
      params: {
        sessionId,
        toolCall: { title: config.permissionTitle || 'Write file: /tmp/x', kind: 'edit' },
        options: config.permissionOptions || [
          { optionId: 'opt-once', name: 'Allow once', kind: 'allow_once' },
          { optionId: 'opt-always', name: 'Allow always', kind: 'allow_always' },
          { optionId: 'opt-reject', name: 'Reject once', kind: 'reject_once' },
        ],
      },
    });
    promptMessageId = msg.id;
    return;
  }
  if (mode === 'hang') {
    promptMessageId = msg.id;
    return;
  }
  if (config.promptSessionNotFoundFor && msg.params?.sessionId === config.promptSessionNotFoundFor) {
    respondError(msg.id, { code: -32602, message: 'Session not found', data: { session_id: 'Session not found' } });
    return;
  }
  if (config.extraServerRequest) {
    const extraId = 'srv-extra-1';
    send({ jsonrpc: '2.0', id: extraId, method: config.extraServerRequest.method, params: config.extraServerRequest.params || {} });
    promptMessageId = msg.id;
    return;
  }

  const updates = config.updates || buildNormalUpdates(mode);
  emitModelEvents(updates);
  if (config.stderrBeforeResponse) process.stderr.write(config.stderrBeforeResponse);
  if (config.stderrNoNewline) process.stderr.write(config.stderrNoNewline);
  if (Array.isArray(config.wireRecords) && process.env.KIMI_CODE_HOME) {
    const wireDir = path.join(process.env.KIMI_CODE_HOME, 'sessions', 'ws1', activeSessionId, 'agents', 'main');
    mkdirSync(wireDir, { recursive: true });
    writeFileSync(path.join(wireDir, 'wire.jsonl'), config.wireRecords.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
  const result = { stopReason: config.promptStopReason || 'end_turn' };
  if (config.promptUsage) result.usage = config.promptUsage;
  promptResponded = true;
  respond(msg.id, result);
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index = buffer.indexOf('\n');
  while (index !== -1) {
    const line = buffer.slice(0, index);
    buffer = buffer.slice(index + 1);
    if (line.trim()) {
      let msg;
      try { msg = JSON.parse(line); } catch { process.exit(3); }
      record('in', msg);
      handleMessage(msg);
    }
    index = buffer.indexOf('\n');
  }
});

setTimeout(() => process.exit(0), 20000).unref();

function handleMessage(msg) {
  if (Array.isArray(config.deferMethods) && config.deferMethods.includes(msg.method)) {
    deferredResponses.push(msg);
    if (deferredResponses.length >= config.deferMethods.length) {
      for (const item of [...deferredResponses].reverse()) {
        respond(item.id, { echoMethod: item.method, echoedId: item.id });
      }
    }
    return;
  }
  if (msg.id !== undefined && msg.method && config.goldenResponses && Array.isArray(config.goldenResponses[msg.method])) {
    for (const raw of config.goldenResponses[msg.method]) {
      record('out-raw', raw);
      process.stdout.write(`${raw}\n`);
    }
    return;
  }
  if (msg.method === 'session/cancel') {
    if (msg.id !== undefined) respond(msg.id, {});
    if (promptMessageId !== null) {
      if (config.cancelBehavior === 'ignore') return;
      notify('session/update', { sessionId: activeSessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'partial before cancel' } } });
      const id = promptMessageId;
      promptMessageId = null;
      respond(id, { stopReason: 'cancelled' });
    }
    return;
  }

  if (msg.id !== undefined && msg.method === undefined) {
    // Response to a server request initiated by the fixture.
    writeFileSync(`${self}.server-response-${String(msg.id)}.json`, JSON.stringify(msg));
    if ((config.mode === 'permission' || config.extraServerRequest) && promptMessageId !== null) {
      const id = promptMessageId;
      promptMessageId = null;
      if (config.permissionFollowupText) {
        notify('session/update', { sessionId: activeSessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: config.permissionFollowupText } } });
      }
      promptResponded = true;
      respond(id, { stopReason: 'end_turn' });
    }
    return;
  }

  switch (msg.method) {
    case 'initialize': {
      if (config.initializeError) { respondError(msg.id, config.initializeError); return; }
      respond(msg.id, {
        protocolVersion: 1,
        agentInfo: { name: 'fake-kimi', version: config.agentInfoVersion || '0.33.0' },
        agentCapabilities: { loadSession: true },
      });
      return;
    }
    case 'test/unknown-trigger':
      respond(msg.id, {});
      return;
    case 'session/new': {
      if (config.newError) { respondError(msg.id, config.newError); return; }
      if (config.replayOnNew) {
        notify('session/update', { sessionId: activeSessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OLD HISTORY' } } });
      }
      activeSessionId = sessionId;
      const body = { sessionId };
      if (modelsBlock !== null) body.models = modelsBlock;
      if (config.configOptions) body.configOptions = config.configOptions;
      respond(msg.id, body);
      return;
    }
    case 'session/resume': {
      if (config.resumeReject && msg.params?.sessionId === config.resumeRejectSession) {
        if (config.resumeDelayMs) setTimeout(() => respondError(msg.id, config.resumeReject), config.resumeDelayMs);
        else respondError(msg.id, config.resumeReject);
        return;
      }
      if (config.resumeAlwaysReject) {
        respondError(msg.id, config.resumeAlwaysReject);
        return;
      }
      // History replay arrives before session/resume response and must be dropped by client.
      notify('session/update', { sessionId: msg.params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'HISTORY_REPLAY_OLD_TURN' } } });
      notify('session/update', { sessionId: msg.params.sessionId, update: { sessionUpdate: 'tool_call', toolCallId: 'old-call', title: 'Shell: rm -rf old' } });
      activeSessionId = config.resumeResult?.sessionId || msg.params.sessionId;
      respond(msg.id, config.resumeResult || {});
      return;
    }
    case 'session/set_model': {
      if (config.setModelError && (!config.setModelErrorSession || msg.params?.sessionId === config.setModelErrorSession)) {
        respondError(msg.id, config.setModelError);
        return;
      }
      currentModelId = msg.params.modelId;
      const body = { models: { currentModelId, availableModels: modelsBlock?.availableModels || [] } };
      if (config.switchedConfigOptions) body.configOptions = config.switchedConfigOptions;
      respond(msg.id, body);
      return;
    }
    case 'session/set_config_option': {
      const behavior = config.effortBehavior || 'confirm';
      if (behavior === 'error') { respondError(msg.id, { code: -32602, message: 'unsupported config option value' }); return; }
      if (behavior === 'omit') { respond(msg.id, { configOptions: [] }); return; }
      const current = behavior === 'wrong-value' ? 'on' : msg.params.value;
      if (msg.params.configId === 'thinking') thinkingValue = current;
      respond(msg.id, {
        configOptions: [
          { id: msg.params.configId, category: 'thought_level', currentValue: current, options: [{ value: current, name: current }] },
        ],
      });
      return;
    }
    case 'session/prompt':
      void handlePrompt(msg);
      return;
    default:
      if (msg.id !== undefined) respondError(msg.id, { code: -32601, message: `unknown method ${msg.method}` });
  }
}

void thinkingValue;
