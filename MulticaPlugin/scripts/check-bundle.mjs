#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PLATFORM_EXTERNALS } from './build.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

function fail(message) {
  throw new Error(message);
}

function importedSpecifiers(code) {
  const found = new Set();
  for (const pattern of [/\brequire\(["']([^"']+)["']\)/g, /\bfrom\s+["']([^"']+)["']/g]) {
    for (let match = pattern.exec(code); match; match = pattern.exec(code)) found.add(match[1]);
  }
  return [...found];
}

export function assertBundleText({ hostCode, clientCode, shared }) {
  if (!clientCode.includes('window.__ModuleLoader__.load({ id: "dsh-multica-plugin", factory: (require) => {')) {
    fail('Client bundle lacks the DSH ModuleLoader wrapper');
  }
  if (/__CLIENT_INTERNALS_DO_NOT_USE|__SECRET_INTERNALS_DO_NOT_USE|react-dom\/client\.production/u.test(clientCode)) {
    fail('Client bundle appears to contain a second React runtime');
  }
  if (/\bnode:(?:fs|path|child_process|sqlite)\b/u.test(clientCode)) fail('Client bundle references Node builtins');
  if (/thirdparty\//u.test(clientCode)) fail('Client bundle contains a thirdparty runtime reference');
  for (const specifier of importedSpecifiers(clientCode)) {
    if (specifier.startsWith('node:')) fail(`Client imports Node module ${specifier}`);
    if (specifier.startsWith('@deepseek-ai/') && !PLATFORM_EXTERNALS.includes(specifier)) {
      fail(`Client imports undeclared DSH module ${specifier}`);
    }
  }
  if (/\brequire\(["']react(?:\/jsx-runtime)?["']\)|\bfrom\s+["']react(?:\/jsx-runtime)?["']/u.test(hostCode)) {
    fail('Host bundle imports React');
  }
  for (const [name, code] of Object.entries(shared)) {
    if (/\bnode:|\bfrom\s+["']react|__ModuleLoader__/u.test(code)) fail(`Shared entry ${name} crosses its runtime boundary`);
    for (const specifier of importedSpecifiers(code)) {
      if (specifier.startsWith('node:') || specifier.startsWith('@deepseek-ai/') || specifier === 'react') {
        fail(`Shared entry ${name} imports forbidden module ${specifier}`);
      }
    }
  }
}

export function checkBundles() {
  const shared = Object.fromEntries(['contracts', 'domain', 'runtime-protocol'].map((name) => [
    name,
    readFileSync(path.join(root, 'lib', `${name}.js`), 'utf8'),
  ]));
  assertBundleText({
    hostCode: readFileSync(path.join(root, 'lib/index.js'), 'utf8'),
    clientCode: readFileSync(path.join(root, 'lib/client.js'), 'utf8'),
    shared,
  });
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    checkBundles();
    console.log('Bundle purity checks passed.');
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
