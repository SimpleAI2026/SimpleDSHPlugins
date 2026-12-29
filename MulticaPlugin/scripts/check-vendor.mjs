// 校验 libs/simplechat 下的 vendor 产物与其 manifest 记录一致，防止手工修改。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function checkVendor(directory) {
  const manifest = JSON.parse(readFileSync(path.join(directory, 'simplechat.manifest.json'), 'utf8'));
  if (!manifest.version || !/^[0-9a-f]{40}$/.test(manifest.sourceCommit ?? '')) {
    throw new Error('simplechat.manifest.json is missing version or sourceCommit.');
  }
  for (const name of ['simplechat.min.js', 'simplechat.min.d.ts']) {
    const actual = createHash('sha256').update(readFileSync(path.join(directory, name))).digest('hex');
    if (actual !== manifest.files?.[name]) {
      throw new Error(`libs/simplechat/${name} does not match the recorded SHA-256. Rebuild it with SimpleChat \`yarn build:min --copy-to\`.`);
    }
  }
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const manifest = checkVendor(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../libs/simplechat'));
    console.log(`SimpleChat ${manifest.version} (${manifest.sourceCommit.slice(0, 7)}) matches its manifest.`);
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
