#!/usr/bin/env node
// @ts-nocheck
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const self = String(process.argv[1]);
const args = process.argv.slice(2);
const configPath = `${self}.config.json`;
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const callsPath = `${self}.calls.jsonl`;
function exitClean(code = 0) {
  process.exitCode = code;
  process.stdin.pause();
  process.stdout.write('', () => process.exit(code));
}
const logCall = (kind, detail = {}) => appendFileSync(callsPath, `${JSON.stringify({ kind, args, ...detail })}\n`);

// Guard: never touch a non-multica profile.
const profileFlagIndex = args.indexOf('--profile');
if (profileFlagIndex >= 0 && args[profileFlagIndex + 1] !== 'multica') {
  logCall('default-profile-touched', { requestedProfile: args[profileFlagIndex + 1] });
  writeFileSync(`${self}.default-profile-touched`, String(args[profileFlagIndex + 1]));
  exitClean(99);
}

if (args[0] === '--version') {
  logCall('version');
  if (config.failVersion) { process.stderr.write('version probe failed\n'); exitClean(5); }
  process.stdout.write(config.versionText || 'dsh 0.3.0-rc.5\n');
  exitClean(0);
} else if (args[0] === 'plugin') {
  logCall('plugin-add', { spec: args[4], pluginArgv: args });
  const behavior = config.installBehavior || 'success';
  if (behavior === 'fail') {
    process.stderr.write('npm ERR! 404 https://deploy:hunter2@registry.example.com/@acme/dsh-runtime\n');
    exitClean(1);
  } else if (behavior === 'exit-zero-no-manifest') {
    exitClean(0);
  } else {
  const dshHome = process.env.DSH_HOME || path.join(process.env.HOME, '.dsh');
  const profileDir = path.join(dshHome, 'profiles', 'multica');
  mkdirSync(profileDir, { recursive: true });
  writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({
    dependencies: { '@multica-ai/dsh-runtime': '1.0.0' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@multica-ai/dsh-runtime'] } },
  }, null, 2));
  process.stdout.write('installed\n');
  exitClean(0);
  }
} else if (args[0] === '--profile' && args[1] === 'multica' && args[2] === '--probe') {
  logCall('probe');
  const mode = config.probeMode || 'ok';
  if (mode === 'ok') {
    if (config.noisyProbeStdout) process.stdout.write('boot log line before json\n');
    process.stdout.write(`${JSON.stringify({ v: 1, type: 'probe', runtime: 'dsh', protocol_version: 1, plugin_version: '0.1.0' })}\n`);
    exitClean(0);
  }
  if (mode === 'incompatible-version') {
    process.stdout.write(`${JSON.stringify({ v: 1, type: 'probe', runtime: 'dsh', protocol_version: 2 })}\n`);
    exitClean(0);
  }
  if (mode === 'wrong-runtime') {
    process.stdout.write(`${JSON.stringify({ v: 1, type: 'probe', runtime: 'other', protocol_version: 1 })}\n`);
    exitClean(0);
  }
  if (mode === 'incompatible-bridge') {
    process.stderr.write('dsh: skipping profile bundle "@multica-ai/dsh-runtime": Error: Plugin @multica-ai/dsh-runtime@0.9.0 is incompatible with dsh 0.3.0-rc.5: requirements >=0.9.0\n');
    exitClean(1);
  }
  if (mode === 'incompatible-core') {
    process.stderr.write('preflight: disabling profile plugin @deepseek-ai/dsh-agent: Plugin @deepseek-ai/dsh-agent@0.2.0 is incompatible with dsh 0.3.0-rc.5: requirements >=0.3.0\n');
    exitClean(1);
  }
  if (mode === 'transient') {
    process.stderr.write('network temporarily unreachable https://user:secretpass@registry.example.com/simple\n');
    exitClean(1);
  }
  if (mode === 'hang') {
    setInterval(() => {}, 1000);
  }
} else if (args[0] === '--profile' && args[1] === 'multica' && args[2] === '--list-models') {
  logCall('list-models');
  if (config.modelsError) {
    process.stderr.write(config.modelsError === true ? 'models failed for token sk-secret-abcdef' : String(config.modelsError));
    exitClean(1);
  }
  const models = config.modelsList !== undefined ? config.modelsList : [
    { id: 'deepseek-official/deepseek-v4-flash', label: 'DeepSeek V4 Flash', provider: 'DeepSeek', default: true, thinking: { supported_levels: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }, { value: 'max', label: 'Max' }], default_level: 'high' } },
    { id: 'openrouter/deepseek-v4-flash', label: 'DeepSeek V4 Flash (OR)', provider: 'OpenRouter', default: false, thinking: { supported_levels: [{ value: 'high', label: 'High' }], default_level: 'high' } },
  ];
  if (config.modelsProtocolVersion !== undefined) {
    process.stdout.write(`${JSON.stringify({ v: config.modelsProtocolVersion, type: 'models', models })}\n`);
  } else {
    process.stdout.write(`${JSON.stringify({ v: 1, type: 'models', models })}\n`);
  }
  if (config.modelsTrailingLine) process.stdout.write(`${config.modelsTrailingLine}\n`);
  exitClean(config.modelsExitCode ?? 0);
} else if (args[0] === '--profile' && args[1] === 'multica' && args[2] === '--stdio') {
  writeFileSync(`${self}.stdio-env.json`, JSON.stringify({ DSH_HOME: process.env.DSH_HOME, HOME: process.env.HOME, customFlag: process.env.FAKE_DSH_PROBE }));
  logCall('stdio');
  const scenario = config.scenario || 'normal';
  if (scenario === 'exit-before-ready') {
    process.stderr.write('fatal: cannot boot profile\n');
    exitClean(2);
  } else if (scenario === 'wrong-runtime-ready') {
    process.stdout.write(`${JSON.stringify({ v: 1, type: 'ready', runtime: 'other' })}\n`);
  } else if (scenario !== 'no-ready') {
    process.stdout.write(`${JSON.stringify({ v: 1, type: 'ready', runtime: 'dsh', plugin_version: 'test', capabilities: {} })}\n`);
  }

  let grandchild = null;
  if (config.spawnGrandchild) {
    grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    writeFileSync(`${self}.grandchild.pid`, String(grandchild.pid));
  }

  const send = (frame) => process.stdout.write(`${typeof frame === 'string' ? frame : JSON.stringify(frame)}\n`);
  const emitSuccess = (requestId, sessionId, resumed) => {
    if (config.emitWrongRequestFrame) {
      send({ v: 1, type: 'text', request_id: 'someone-elses-request', content: 'WRONG REQUEST TEXT' });
      send({ v: 1, type: 'result', request_id: 'someone-elses-request', status: 'failed', output: 'WRONG RESULT', session_id: 'wrong' });
    }
    if (config.emitInvalidJsonLine) process.stdout.write('not-a-json-frame\n');
    send({ v: 1, type: 'session', request_id: requestId, session_id: sessionId, resumed: Boolean(resumed) });
    send({ v: 1, type: 'thinking', request_id: requestId, content: 'planning tool use' });
    send({ v: 1, type: 'tool_call', request_id: requestId, call_id: 'call-1', name: 'bash', arguments: '{"command":"pwd"}' });
    send({ v: 1, type: 'tool_result', request_id: requestId, call_id: 'call-1', name: 'bash', output: '/work', is_error: false });
    send({ v: 1, type: 'text', request_id: requestId, content: config.finalText || 'DSH done' });
    send({ v: 1, type: 'usage', request_id: requestId, provider: 'deepseek-official', model: config.usageModel || 'deepseek-v4-flash', input_tokens: 12, output_tokens: 3, cache_read_tokens: 2 });
    if (config.halfLineFrame) {
      const raw = JSON.stringify({ v: 1, type: 'text', request_id: requestId, content: ' tail' });
      process.stdout.write(raw.slice(0, 25));
      setTimeout(() => {
        process.stdout.write(`${raw.slice(25)}\n`);
        send({ v: 1, type: 'result', request_id: requestId, status: 'completed', session_id: sessionId, output: config.finalText || 'DSH done', resume_rejected: false });
        if (!config.lingerAfterResult) exitClean(0);
      }, 25);
      return;
    }
    send({ v: 1, type: 'result', request_id: requestId, status: 'completed', session_id: sessionId, output: config.finalText || 'DSH done', resume_rejected: false });
    if (config.stderrOnExit) process.stderr.write(config.stderrOnExit);
    if (!config.lingerAfterResult) exitClean(0);
  };

  let buffer = '';
  let currentRequest = null;
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    let index = buffer.indexOf('\n');
    while (index !== -1) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (line.trim()) {
        let cmd;
        try { cmd = JSON.parse(line); } catch { exitClean(8); }
        appendFileSync(`${self}.commands.jsonl`, `${JSON.stringify(cmd)}\n`);
        if (cmd.type === 'cancel') {
          currentRequest = currentRequest || cmd.request_id;
          if (config.cancelBehavior === 'ignore') continue;
          send({ v: 1, type: 'result', request_id: cmd.request_id, status: 'cancelled', session_id: config.sessionId || 'dsh-ses-1', output: '', resume_rejected: false });
          if (!config.lingerAfterResult) exitClean(0);
        } else if (cmd.type === 'execute') {
          currentRequest = cmd.request_id;
          handleExecute(cmd);
        }
      }
      index = buffer.indexOf('\n');
    }
  });
  process.stdin.on('end', () => {
    if (!config.lingerAfterStdinEnd) exitClean(0);
  });

  function handleExecute(cmd) {
    const sid = config.sessionId || 'dsh-ses-1';
    if (config.emitUnknownVersionFrame) send({ v: 99, type: 'text', request_id: cmd.request_id, content: 'bad version' });
    if (scenario === 'wrong-runtime-ready') return;
    if (config.forceProtocolError) {
      send({ v: 1, type: 'protocol_error', request_id: cmd.request_id, code: config.forceProtocolError.code || 'bad_frame', message: config.forceProtocolError.message || 'malformed protocol frame' });
      setTimeout(() => exitClean(1), 20);
      return;
    }
    if (scenario === 'failed-no-resume-flag') {
      send({ v: 1, type: 'result', request_id: cmd.request_id, status: 'failed', session_id: sid, error: { code: 'upstream_overloaded', message: 'provider overloaded' } });
      setTimeout(() => exitClean(0), 20);
      return;
    }
    if (scenario === 'exit-after-ready-no-result') {
      setTimeout(() => exitClean(3), 20);
      return;
    }
    if (scenario === 'exit-before-ready') return;
    if (scenario === 'model-rejected') {
      if (cmd.reasoning_effort && config.rejectEffortCode) {
        send({ v: 1, type: 'result', request_id: cmd.request_id, status: 'failed', error: { code: config.rejectEffortCode, message: `effort ${cmd.reasoning_effort} is not supported` }, resume_rejected: false });
      } else {
        send({ v: 1, type: 'result', request_id: cmd.request_id, status: 'failed', error: { code: config.rejectModelCode || 'model_not_found', message: `model ${cmd.model?.provider}/${cmd.model?.id} not allowed` }, resume_rejected: false });
      }
      if (!config.lingerAfterResult) exitClean(0);
      return;
    }
    if (scenario === 'resume-rejected') {
      if (cmd.resume_session_id) {
        if (config.rejectViaProtocolError) {
          send({ v: 1, type: 'protocol_error', request_id: cmd.request_id, code: 'resume_rejected', message: 'session not found or expired' });
          setTimeout(() => exitClean(1), 20);
          return;
        }
        send({ v: 1, type: 'result', request_id: cmd.request_id, status: 'failed', session_id: cmd.resume_session_id, error: { code: 'session_not_found', message: 'session not found' }, resume_rejected: true });
        setTimeout(() => exitClean(0), 20);
        return;
      }
      emitSuccess(cmd.request_id, 'dsh-ses-fresh', false);
      return;
    }
    if (scenario === 'no-result-keep-alive' || scenario === 'no-ready' || scenario === 'hang') {
      if (scenario !== 'no-ready') send({ v: 1, type: 'session', request_id: cmd.request_id, session_id: sid, resumed: false });
      send({ v: 1, type: 'text', request_id: cmd.request_id, content: 'partial output only' });
      return;
    }
    if (scenario === 'result-then-linger') {
      send({ v: 1, type: 'text', request_id: cmd.request_id, content: 'finished text' });
      send({ v: 1, type: 'result', request_id: cmd.request_id, status: 'completed', session_id: sid, output: config.finalText || 'finished text', resume_rejected: false });
      // Stay alive without result-repeated output; adapter must stop process promptly.
      return;
    }
    emitSuccess(cmd.request_id, sid, Boolean(cmd.resume_session_id));
  }

  setTimeout(() => { if (scenario === 'hang' || scenario === 'no-ready') exitClean(0); }, 30000).unref();
  process.stdin.resume();
} else {
  logCall('unexpected-args');
  exitClean(7);
}
