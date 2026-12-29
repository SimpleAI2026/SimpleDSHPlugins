import { build } from 'esbuild';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

export const PLATFORM_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
];

function createClientPurityPlugin() {
  return {
    name: 'wx-client-purity',
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, (args) => {
        if (PLATFORM_EXTERNALS.includes(args.path)) return { path: args.path, external: true };
        if (args.path.startsWith('@deepseek-ai/')) {
          return { errors: [{ text: `Undeclared DSH runtime import in Client: ${args.path}` }] };
        }
        if (args.path.startsWith('node:')) {
          return { errors: [{ text: `Node builtin import forbidden in Client: ${args.path}` }] };
        }
        if (args.path === 'jsdom' || args.path.startsWith('jsdom/')) {
          return { errors: [{ text: `Host-only jsdom import forbidden in Client: ${args.path}` }] };
        }
        if (args.path === '@wenyan-md/core/wrapper' || args.path === '@wenyan-md/core/publish') {
          return { errors: [{ text: `Forbidden Wenyan subpath import: ${args.path}` }] };
        }
        return null;
      });
    },
  };
}

export async function buildArtifacts({ write = true } = {}) {
  const hostResult = await build({
    absWorkingDir: root,
    entryPoints: ['src/host/index.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    charset: 'utf8',
    write: false,
    external: ['@deepseek-ai/*', 'node:*', '@wenyan-md/core', 'css-tree', 'dompurify', 'jsdom', 'zod'],
    logLevel: 'warning',
    banner: { js: '// Generated from src/host/index.ts. Do not edit; run npm run build.' },
  });

  const clientResult = await build({
    absWorkingDir: root,
    entryPoints: ['src/client/index.tsx'],
    bundle: true,
    platform: 'browser',
    format: 'cjs',
    target: 'es2022',
    jsx: 'automatic',
    charset: 'utf8',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.css': 'text', '.json': 'json' },
    plugins: [createClientPurityPlugin()],
    logLevel: 'warning',
  });

  const clientBody = clientResult.outputFiles[0].text;
  const clientCode = [
    '// Generated from src/client/index.tsx. Do not edit; run npm run build.',
    `window.__ModuleLoader__.load({ id: ${JSON.stringify(manifest.name)}, factory: (require) => {`,
    'var module = { exports: {} }; var exports = module.exports;',
    clientBody,
    'return module.exports; } });',
    '',
  ].join('\n');

  const hostCode = hostResult.outputFiles[0].text;

  if (write) {
    await rm(path.join(root, 'lib'), { recursive: true, force: true });
    await mkdir(path.join(root, 'lib'), { recursive: true });
    await writeFile(path.join(root, 'lib/index.js'), hostCode, 'utf8');
    await writeFile(path.join(root, 'lib/client.js'), clientCode, 'utf8');
  }

  return { hostCode, clientCode };
}

export async function checkArtifacts() {
  const { hostCode, clientCode } = await buildArtifacts({ write: false });
  const normalize = (s) => s.replaceAll(/\r\n/g, '\n');
  const [diskHost, diskClient] = await Promise.all([
    readFile(path.join(root, 'lib/index.js'), 'utf8').catch(() => ''),
    readFile(path.join(root, 'lib/client.js'), 'utf8').catch(() => ''),
  ]);
  if (normalize(diskHost) !== normalize(hostCode)) throw new Error('lib/index.js is missing or out of date. Run npm run build.');
  if (normalize(diskClient) !== normalize(clientCode)) throw new Error('lib/client.js is missing or out of date. Run npm run build.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    if (process.argv.includes('--check')) {
      await checkArtifacts();
      console.log('WechatArticlePlugin build artifacts match their sources.');
    } else {
      await buildArtifacts();
      console.log('Built WechatArticlePlugin Host and Client bundles.');
    }
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
