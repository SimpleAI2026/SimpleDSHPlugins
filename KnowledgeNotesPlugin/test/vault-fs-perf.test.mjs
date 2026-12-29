import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

let VaultFs;
let tmpRoot;
let outsideDir;

async function oldSerialScan(vfs, rootDir) {
  const results = [];
  const isIgnored = (rel) => vfs.isIgnored(rel);
  const walk = async (dirAbs, dirRel) => {
    let entries;
    try { entries = await fs.readdir(dirAbs, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const relPath = dirRel ? `${dirRel}/${entry.name}` : entry.name;
      if (isIgnored(relPath)) continue;
      let st;
      try { st = await fs.lstat(path.join(dirAbs, entry.name)); } catch { continue; }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        results.push({ relPath, kind: 'folder' });
        await walk(path.join(dirAbs, entry.name), relPath);
      } else if (st.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        results.push({ relPath, kind: 'note', sizeBytes: st.size });
      }
    }
  };
  await walk(rootDir, '');
  return results;
}

before(async () => {
  const bundle = await build({
    entryPoints: [path.join(root, 'src/host/vault-fs.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['node:*'],
    write: false,
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, mod, mod.exports);
  ({ VaultFs } = mod.exports);

  tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-vfs-perf-'));
  outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-vfs-outside-'));
  await fs.writeFile(path.join(outsideDir, 'secret.md'), '# Outside Secret\nDO NOT READ\n');

  const writes = [];
  for (let d = 0; d < 100; d++) {
    const sub = path.join(tmpRoot, `dir-${String(d).padStart(3, '0')}`);
    await fs.mkdir(sub, { recursive: true });
    for (let i = 0; i < 200; i++) {
      writes.push(fs.writeFile(path.join(sub, `n-${String(i).padStart(3, '0')}.md`), `# Note ${d}-${i}\nbody ${i}\n`));
    }
    if (d % 10 === 0) writes.push(fs.writeFile(path.join(sub, `pic-${d}.png`), 'png'));
  }
  await Promise.all(writes);
  await fs.mkdir(path.join(tmpRoot, '.git'), { recursive: true });
  await fs.writeFile(path.join(tmpRoot, '.git', 'ignored.md'), '# git\n');
  await fs.writeFile(path.join(tmpRoot, 'too-big.md'), 'x'.repeat(4096));
  await fs.writeFile(path.join(tmpRoot, 'nul.md'), Buffer.from([0x23, 0x20, 0x00, 0xff]));
  await fs.writeFile(path.join(tmpRoot, 'badutf8.md'), Buffer.from([0x23, 0x20, 0xc3, 0x28]));
  await fs.symlink(path.join(outsideDir, 'secret.md'), path.join(tmpRoot, 'link.md'));
});

after(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true });
  await fs.rm(outsideDir, { recursive: true, force: true });
});

describe('VaultFs fast scan and fd read', () => {
  it('scans 20k notes faster than old serial lstat walk with identical visible note set', async () => {
    const vfs = new VaultFs({ rootPath: tmpRoot, ignoreGlobs: ['.foam/**'], maxNoteBytes: 1024 });
    await vfs.ensureAvailable();

    await vfs.scanMarkdownFiles();
    const tOld0 = performance.now();
    const oldEntries = await oldSerialScan(vfs, tmpRoot);
    const tOld = performance.now() - tOld0;

    const tNew0 = performance.now();
    const scan = await vfs.scanFileSignatures();
    const tNew = performance.now() - tNew0;

    const ratio = tOld / Math.max(1, tNew);
    console.log(`scan speed: old=${tOld.toFixed(1)}ms new=${tNew.toFixed(1)}ms speedup=${ratio.toFixed(2)}x`);
    assert.ok(ratio > 1.5, `expected faster scan, got ${ratio.toFixed(2)}x`);

    const oldNotes = oldEntries.filter((e) => e.kind === 'note' && e.sizeBytes <= 1024).map((e) => e.relPath).sort();
    const newNotes = scan.notes.map((n) => n.relPath).sort();
    assert.equal(newNotes.length, 20002);
    assert.deepEqual(newNotes, oldNotes);
    assert.ok(!newNotes.some((p) => p.startsWith('.git/') || p === 'link.md'));

    const big = scan.entries.find((e) => e.relPath === 'too-big.md');
    assert.equal(big.kind, 'abnormal');
    assert.equal(big.reason, 'File exceeds maxNoteBytes (4096 bytes)');
    assert.equal(big.sizeBytes, 4096);
    assert.equal(scan.sigMap.get('too-big.md')[0], 4096);
  });

  it('readScannedNoteFast rejects NUL, invalid UTF-8, symlinks and traversal with exact codes', async () => {
    const vfs = new VaultFs({ rootPath: tmpRoot, ignoreGlobs: ['.foam/**'], maxNoteBytes: 1024 });
    await vfs.ensureAvailable();

    const good = await vfs.readScannedNoteFast('dir-000/n-000.md');
    assert.match(good.content, /# Note 0-0/);
    assert.match(good.version, /^v1:/);
    assert.equal(good.sig.length, 4);

    await assert.rejects(vfs.readScannedNoteFast('nul.md'), (e) => e.code === 'UNSUPPORTED_ENCODING');
    await assert.rejects(vfs.readScannedNoteFast('badutf8.md'), (e) => e.code === 'UNSUPPORTED_ENCODING');
    await assert.rejects(vfs.readScannedNoteFast('link.md'), (e) => e.code === 'SYMLINK_FORBIDDEN');
    await assert.rejects(vfs.readScannedNoteFast('too-big.md'), (e) => e.code === 'FILE_TOO_LARGE');
    await assert.rejects(vfs.readScannedNoteFast('../outside.md'), (e) => e.code === 'PATH_OUTSIDE_VAULT');
    await assert.rejects(vfs.readScannedNoteFast('.foam/x.md'), (e) => e.code === 'PATH_OUTSIDE_VAULT');

    // Post-scan symlink swap must be caught by O_NOFOLLOW
    const victim = path.join(tmpRoot, 'dir-001', 'n-010.md');
    const backup = path.join(tmpRoot, 'dir-001', 'n-010-backup.tmp');
    await fs.rename(victim, backup);
    await fs.symlink(path.join(outsideDir, 'secret.md'), victim);
    try {
      await assert.rejects(vfs.readScannedNoteFast('dir-001/n-010.md'), (e) => e.code === 'SYMLINK_FORBIDDEN');
    } finally {
      await fs.rm(victim);
      await fs.rename(backup, victim);
    }
  });

  it('scanFileSignatures honours pre-aborted signal with CANCELLED', async () => {
    const vfs = new VaultFs({ rootPath: tmpRoot, ignoreGlobs: [], maxNoteBytes: 2 * 1024 * 1024 });
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(vfs.scanFileSignatures(controller.signal), (e) => e.code === 'CANCELLED');
  });
});
