#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import path from 'node:path';

const executable = String(process.argv[1]);
const name = path.basename(executable);
const args = process.argv.slice(2);
appendFileSync(`${executable}.calls.jsonl`, `${JSON.stringify(args)}\n`);

if (args[0] === '--version') {
  process.stdout.write(`${name} 1.4.0\n`);
} else if (args[0] === '--help') {
  if (name.startsWith('codex')) process.stdout.write('app-server --listen stdio:// --models\n');
  else if (name.startsWith('claude')) process.stdout.write('--output-format stream-json --input-format stream-json --resume\n');
  else process.stdout.write('-p --output-format stream-json --conversation --steer --interrupt\n');
} else if (args[0] === 'debug' && args[1] === 'models') {
  process.stdout.write(JSON.stringify({ models: [{ slug: 'synthetic-test-model', display_name: 'Synthetic Test', default_reasoning_level: 'medium', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] }] }) + '\n');
} else if (args[0] === 'models') {
  process.stdout.write('synthetic-test-model\tSynthetic Test\n');
} else if (args.includes('--print') && args.includes('list_models')) {
  process.stdout.write('list_models must use stdin\n');
} else if (args.includes('--print')) {
  let input = '';
  for await (const chunk of process.stdin) input += String(chunk);
  const request = JSON.parse(input.trim().split(/\r?\n/)[0] ?? '{}');
  process.stdout.write(`${JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: request.request_id ?? 'multica-list-models', response: { models: [
    { value: 'synthetic-test-model', resolvedModel: 'synthetic-test-model', displayName: 'Synthetic Test', supportsEffort: false },
  ] } } })}\n`);
} else {
  process.stderr.write(`Unsupported fake probe: ${args.join(' ')}\n`);
  process.exitCode = 2;
}
