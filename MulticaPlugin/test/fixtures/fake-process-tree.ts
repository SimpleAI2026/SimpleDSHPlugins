import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [mode, metadata, ignoreTerm, childIgnoreTerm] = process.argv.slice(2);
if (!mode || !metadata) throw new Error('mode and metadata are required');
process.on('SIGTERM', () => {
  if (ignoreTerm !== 'ignore') process.exit(0);
});
if (mode === 'parent') {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'child', metadata, childIgnoreTerm ?? ignoreTerm ?? ''], {
    stdio: 'ignore',
    shell: false,
  });
  writeFileSync(metadata, JSON.stringify({ parent: process.pid, child: child.pid }));
} else {
  writeFileSync(`${metadata}.ready`, String(process.pid));
}
setInterval(() => undefined, 1000);
