#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PLATFORM_EXTERNALS } from './build.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

function importedSpecifiers(code) {
  const found = new Set();
  for (const pattern of [/\brequire\(["']([^"']+)["']\)/g, /\bfrom\s+["']([^"']+)["']/g]) {
    for (let match = pattern.exec(code); match; match = pattern.exec(code)) found.add(match[1]);
  }
  return [...found];
}

export function checkBundles() {
  const hostCode = readFileSync(path.join(root, 'lib/index.js'), 'utf8');
  const clientCode = readFileSync(path.join(root, 'lib/client.js'), 'utf8');
  const workerCode = readFileSync(path.join(root, 'lib/graph-layout-worker.js'), 'utf8');

  if (!clientCode.includes('window.__ModuleLoader__.load({ id: "dsh-knowledge-notes-plugin", factory: (require) => {')) {
    throw new Error('Client bundle lacks DSH ModuleLoader wrapper');
  }
  if (/__CLIENT_INTERNALS_DO_NOT_USE|__SECRET_INTERNALS_DO_NOT_USE|react-dom\/client\.production/u.test(clientCode)) {
    throw new Error('Client bundle appears to contain a second React runtime');
  }
  if (/\bnode:(?:fs|path|child_process|vm)\b/u.test(clientCode)) {
    throw new Error('Client bundle references Node builtins');
  }
  if (/foam-core\/scripting/u.test(hostCode) || /foam-core\/scripting/u.test(clientCode)) {
    throw new Error('Forbidden foam-core/scripting import detected');
  }
  for (const spec of importedSpecifiers(clientCode)) {
    if (spec.startsWith('node:')) throw new Error(`Client imports Node module ${spec}`);
    if (spec === 'foam-core' || spec.startsWith('foam-core/') || spec === 'minisearch') {
      throw new Error(`Client imports Host-only kernel dependency ${spec}`);
    }
    if (spec.startsWith('@deepseek-ai/') && !PLATFORM_EXTERNALS.includes(spec)) {
      throw new Error(`Client imports undeclared DSH module ${spec}`);
    }
  }
  for (const spec of importedSpecifiers(workerCode)) {
    if (spec === 'react' || spec.startsWith('react/') || spec.startsWith('react-dom') || spec.startsWith('@deepseek-ai/') || spec === 'foam-core' || spec === 'minisearch') {
      throw new Error(`Worker bundle imports disallowed module ${spec}`);
    }
  }
  if (/\brequire\(["']react(?:\/jsx-runtime)?["']\)|\bfrom\s+["']react(?:\/jsx-runtime)?["']/u.test(hostCode)) {
    throw new Error('Host bundle imports React');
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    checkBundles();
    console.log('KnowledgeNotesPlugin bundle purity checks passed.');
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
