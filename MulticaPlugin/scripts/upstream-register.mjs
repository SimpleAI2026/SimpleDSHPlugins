#!/usr/bin/env node
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256File } from './upstream-core.mjs';
import { assertPortableRelative, resolveInside, walkFiles } from './upstream-fs.mjs';

const pluginRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const paths = [];
const features = [];
const tests = [];
let mode = 'verbatim';
let sourceRoot = path.resolve(pluginRoot, '../thirdparty/multica');
let directory = null;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === '--path') paths.push(argv(args, ++index));
  else if (arg === '--directory') directory = argv(args, ++index);
  else if (arg === '--mode') mode = argv(args, ++index);
  else if (arg === '--feature') features.push(argv(args, ++index));
  else if (arg === '--test') tests.push(argv(args, ++index));
  else if (arg === '--source-root') sourceRoot = path.resolve(argv(args, ++index));
  else throw new Error(`Unknown argument: ${arg}`);
}
if (!features.length || !tests.length || (!paths.length && !directory)) {
  throw new Error('Use --path/--directory, at least one --feature and --test, and --mode verbatim|overlay');
}
if (!['verbatim', 'overlay'].includes(mode)) throw new Error(`Unsupported mode: ${mode}`);
if (directory) paths.push(...walkFiles(resolveInside(sourceRoot, directory, 'source directory'), directory));
const manifestPath = path.join(pluginRoot, 'upstream/manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
for (const source of new Set(paths)) {
  const portable = assertPortableRelative(source, 'source');
  const mirror = `upstream/${portable}`;
  const sourcePath = resolveInside(sourceRoot, portable, 'source');
  const mirrorPath = resolveInside(pluginRoot, mirror, 'mirror');
  mkdirSync(path.dirname(mirrorPath), { recursive: true });
  copyFileSync(sourcePath, mirrorPath);
  const record = {
    source: portable,
    mirror,
    ...(mode === 'overlay' ? { overlay: `overlays/${portable}` } : {}),
    mode,
    features: [...new Set(features)],
    tests: [...new Set(tests)],
    status: 'active',
    sourceSha256: sha256File(sourcePath),
    mirrorSha256: sha256File(mirrorPath),
  };
  const index = manifest.files.findIndex((file) => file.source === portable);
  if (index >= 0) manifest.files[index] = { ...manifest.files[index], ...record };
  else manifest.files.push(record);
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Registered ${new Set(paths).size} ${mode} files.`);

function argv(args, index) {
  if (index >= args.length) throw new Error('Missing argument value');
  return args[index];
}
