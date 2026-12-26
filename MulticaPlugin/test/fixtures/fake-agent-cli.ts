import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const scenario = process.env.FAKE_AGENT_SCENARIO ?? 'success';
const prompt = process.env.FAKE_AGENT_PROMPT ?? 'fixture';
const emit = (event: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(event)}\n`);
process.on('SIGTERM', () => process.exit(0));

if (scenario === 'empty') {
  emit({ type: 'tool_use', callId: 'call-empty', tool: 'Read', input: { path: 'tracked.txt' } });
  emit({ type: 'tool_result', callId: 'call-empty', tool: 'Read', output: 'base' });
} else if (scenario === 'fail') {
  emit({ type: 'tool_use', callId: 'call-fail', tool: 'Read', input: { path: 'tracked.txt' } });
  emit({ type: 'tool_result', callId: 'call-fail', tool: 'Read', output: 'base' });
  emit({ type: 'error', message: 'synthetic provider failure', code: 'provider_error', retryable: false });
  process.exitCode = 2;
} else {
  emit({ type: 'message', content: 'Working on the fixture', delta: false });
  emit({ type: 'tool_use', callId: `call-${scenario}`, tool: 'Write', input: { path: 'agent-output.txt', content: prompt } });
  writeFileSync(path.join(process.cwd(), 'agent-output.txt'), `${prompt}\n`);
  emit({ type: 'tool_result', callId: `call-${scenario}`, tool: 'Write', output: 'written secret-value' });
  if (scenario === 'slow') {
    const releaseFile = process.env.FAKE_AGENT_RELEASE_FILE;
    if (releaseFile) {
      while (!existsSync(releaseFile)) await new Promise<void>((resolve) => setTimeout(resolve, 5));
    }
  }
  emit({ type: 'message', content: `Implemented: ${prompt}`, delta: false });
  emit({ type: 'status', status: 'result', sessionId: `fake-session-${scenario}` });
}
