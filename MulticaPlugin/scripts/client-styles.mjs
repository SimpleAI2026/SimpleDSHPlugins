import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLIENT_STYLES_DIR = path.resolve(fileURLToPath(new URL('../src/client/styles', import.meta.url)));

/** The Client stylesheet is `src/client/styles/*.css` concatenated in file name order. */
export function clientStyleFiles() {
  return readdirSync(CLIENT_STYLES_DIR).filter((name) => /^\d{2}-[a-z-]+\.css$/.test(name)).sort()
    .map((name) => path.join(CLIENT_STYLES_DIR, name));
}

export function readClientStyles() {
  return clientStyleFiles().map((file) => readFileSync(file, 'utf8')).join('');
}
