import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CLIENT_STYLES_DIR, clientStyleFiles, readClientStyles } from './client-styles.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

export const PLATFORM_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
];

function resolveModuleFile(target) {
  const candidates = [target, `${target}.ts`, `${target}.tsx`, `${target}.d.ts`, path.join(target, 'index.ts'), path.join(target, 'index.tsx')];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
}

function clientPurityPlugin(cacheRoot) {
  return {
    name: 'multica-client-purity',
    setup(builder) {
      builder.onResolve({ filter: /^@multica\/shared\// }, (args) => ({
        path: resolveModuleFile(path.join(root, 'src/shared', args.path.slice('@multica/shared/'.length))),
      }));
      builder.onResolve({ filter: /^@multica\/dsh\// }, (args) => ({
        path: resolveModuleFile(path.join(root, 'src/client', args.path.slice('@multica/dsh/'.length))),
      }));
      builder.onResolve({ filter: /^@multica\/(core|ui|views)(\/|$)/ }, (args) => {
        const match = args.path.match(/^@multica\/(core|ui|views)(?:\/(.*))?$/);
        const target = path.join(cacheRoot, 'packages', match[1], match[2] ?? 'index.ts');
        const resolved = resolveModuleFile(target);
        return resolved ? { path: resolved } : { errors: [{ text: `Unregistered Multica import: ${args.path}` }] };
      });
      builder.onResolve({ filter: /.*/ }, (args) => {
        if (PLATFORM_EXTERNALS.includes(args.path)) return { path: args.path, external: true };
        if (args.path.startsWith('@deepseek-ai/')) {
          return { errors: [{ text: `Undeclared DSH runtime import: ${args.path}` }] };
        }
        if (args.path.startsWith('node:')) {
          return { errors: [{ text: `Node import in Client: ${args.path}` }] };
        }
        if (args.path.includes('thirdparty/')) {
          return { errors: [{ text: `Client cannot import thirdparty directly: ${args.path}` }] };
        }
        return null;
      });
    },
  };
}

export function mergeClientSources({
  upstreamRoot = path.join(root, 'upstream/packages'),
  overlayRoot = path.join(root, 'overlays/packages'),
  targetRoot = path.join(root, '.cache/multica-client/packages'),
} = {}) {
  rmSync(targetRoot, { recursive: true, force: true });
  mkdirSync(targetRoot, { recursive: true });
  if (existsSync(upstreamRoot)) cpSync(upstreamRoot, targetRoot, { recursive: true, force: true });
  if (existsSync(overlayRoot)) cpSync(overlayRoot, targetRoot, { recursive: true, force: true });
  return targetRoot;
}

function clientStylesPlugin() {
  return {
    name: 'multica-client-styles',
    setup(builder) {
      builder.onResolve({ filter: /^\.\/styles\.css$/ }, () => ({ path: 'styles.css', namespace: 'multica-styles' }));
      builder.onLoad({ filter: /.*/, namespace: 'multica-styles' }, () => ({
        contents: readClientStyles(), loader: 'text', watchFiles: clientStyleFiles(), watchDirs: [CLIENT_STYLES_DIR],
      }));
    },
  };
}

async function bundle(entryPoint, options = {}) {
  const result = await build({
    absWorkingDir: root,
    entryPoints: [entryPoint],
    bundle: true,
    charset: 'utf8',
    sourcemap: false,
    write: false,
    logLevel: 'warning',
    ...options,
  });
  return result.outputFiles[0].text;
}

async function buildArtifactsUnlocked({ write = true } = {}) {
  const cacheName = `multica-client-${process.pid}`;
  const cacheRoot = path.join(root, '.cache', cacheName);
  mergeClientSources({ targetRoot: path.join(cacheRoot, 'packages') });
  const hostCode = await bundle('src/host/index.ts', {
    platform: 'node',
    format: 'esm',
    target: 'node24',
    external: ['@deepseek-ai/*', 'node:*'],
    banner: { js: '// Generated from src/host/index.ts. Do not edit; run npm run build.' },
  });
  const bridgeCliCode = await bundle('src/host/agent/bridge/cli.ts', {
    platform: 'node',
    format: 'esm',
    target: 'node24',
    external: ['node:*'],
    banner: { js: '#!/usr/bin/env node\n// Generated from src/host/agent/bridge/cli.ts. Do not edit; run npm run build.' },
  });
  const clientBodyWithCachePath = await bundle('src/client/index.tsx', {
    platform: 'browser',
    format: 'cjs',
    target: 'es2022',
    jsx: 'automatic',
    loader: { '.css': 'text' },
    // vendor 的 SimpleChat 读取 import.meta.env；固定为空对象，客户端产物不带任何环境变量。
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [clientStylesPlugin(), clientPurityPlugin(cacheRoot)],
  });
  const clientBody = clientBodyWithCachePath.replaceAll(`.cache/${cacheName}`, '.cache/multica-client');
  const clientCode = [
    '// Generated from src/client/index.tsx. Do not edit; run npm run build.',
    `window.__ModuleLoader__.load({ id: ${JSON.stringify(manifest.name)}, factory: (require) => {`,
    'var module = { exports: {} }; var exports = module.exports;',
    clientBody,
    'return module.exports; } });',
    '',
  ].join('\n');
  const shared = {};
  for (const [name, entry] of [
    ['contracts', 'src/shared/contracts/index.ts'],
    ['domain', 'src/shared/domain/index.ts'],
    ['runtime-protocol', 'src/shared/runtime-protocol/index.ts'],
  ]) {
    shared[name] = await bundle(entry, {
      platform: 'neutral',
      format: 'esm',
      target: 'es2022',
      external: ['@deepseek-ai/*'],
      banner: { js: `// Generated from ${entry}. Do not edit; run npm run build.` },
    });
  }
  if (write) {
    rmSync(path.join(root, 'lib'), { recursive: true, force: true });
    mkdirSync(path.join(root, 'lib'), { recursive: true });
    writeFileSync(path.join(root, 'lib/index.js'), hostCode);
    writeFileSync(path.join(root, 'lib/client.js'), clientCode);
    writeFileSync(path.join(root, 'lib/bridge-cli.js'), bridgeCliCode);
    for (const [name, code] of Object.entries(shared)) writeFileSync(path.join(root, `lib/${name}.js`), code);
  }
  return { hostCode, clientCode, bridgeCliCode, shared };
}

let buildQueue = Promise.resolve();

export function buildArtifacts({ write = true } = {}) {
  const result = buildQueue.then(() => buildArtifactsUnlocked({ write }));
  buildQueue = result.then(() => undefined, () => undefined);
  return result;
}

export async function checkArtifacts() {
  const artifacts = await buildArtifacts({ write: false });
  const normalize = (value) => value.replaceAll(/\r\n/g, '\n');
  const expected = {
    'index.js': artifacts.hostCode,
    'client.js': artifacts.clientCode,
    'bridge-cli.js': artifacts.bridgeCliCode,
    ...Object.fromEntries(Object.entries(artifacts.shared).map(([name, code]) => [`${name}.js`, code])),
  };
  for (const [name, code] of Object.entries(expected)) {
    const disk = readFileSync(path.join(root, 'lib', name), 'utf8');
    if (normalize(disk) !== normalize(code)) throw new Error(`lib/${name} is missing or out of date. Run npm run build.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    if (process.argv.includes('--check')) {
      await checkArtifacts();
      console.log('All Multica build artifacts match their sources.');
    } else {
      await buildArtifacts();
      console.log('Built Host, Client, contracts, domain, and runtime-protocol.');
    }
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
