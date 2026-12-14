import { build } from 'esbuild';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

export const PLATFORM_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
];

function createPurityPlugin() {
  return {
    name: 'dsh-client-bundle-purity',
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, (args) => {
        if (args.path === 'react' || args.path === 'react/jsx-runtime' || args.path === 'react-dom' || args.path === 'react-dom/client') {
          return { path: args.path, external: true };
        }
        if (args.path.startsWith('@deepseek-ai/')) {
          if (PLATFORM_EXTERNALS.includes(args.path)) {
            return { path: args.path, external: true };
          }
          return {
            errors: [{
              text: `Client bundle purity gate: "${args.path}" is not in PLATFORM_EXTERNALS. Use import type for types or Cordis services at runtime.`,
            }],
          };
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
    sourcemap: false,
    write: false,
    external: ['@deepseek-ai/*', 'node:*'],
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
    sourcemap: false,
    minify: false,
    write: false,
    metafile: true,
    define: {
      'process.env.NODE_ENV': '"production"',
    },
    plugins: [createPurityPlugin()],
    logLevel: 'warning',
  });

  const clientBody = clientResult.outputFiles[0].text;
  if (/__CLIENT_INTERNALS_DO_NOT_USE|__SECRET_INTERNALS_DO_NOT_USE/u.test(clientBody)) {
    throw new Error('Client bundle leaked React internals; host React must remain external.');
  }

  const wrappedClient = [
    '// Generated from src/client/index.tsx. Do not edit; run npm run build.',
    `window.__ModuleLoader__.load({ id: ${JSON.stringify(manifest.name)}, factory: (require) => {`,
    'var module = { exports: {} }; var exports = module.exports;',
    clientBody,
    'return module.exports; } });',
    '',
  ].join('\n');

  const hostCode = hostResult.outputFiles[0].text;

  if (write) {
    await rm(join(root, 'lib'), { recursive: true, force: true });
    await mkdir(join(root, 'lib'), { recursive: true });
    await writeFile(join(root, 'lib/index.js'), hostCode, 'utf8');
    await writeFile(join(root, 'lib/client.js'), wrappedClient, 'utf8');
  }

  return { hostCode, clientCode: wrappedClient };
}

export async function checkArtifacts() {
  const { hostCode, clientCode } = await buildArtifacts({ write: false });
  const normalize = (s) => s.replace(/\r\n/g, '\n');
  const [diskHost, diskClient] = await Promise.all([
    readFile(join(root, 'lib/index.js'), 'utf8').catch(() => ''),
    readFile(join(root, 'lib/client.js'), 'utf8').catch(() => ''),
  ]);
  if (normalize(diskHost) !== normalize(hostCode)) {
    throw new Error('lib/index.js is missing or out of date. Run npm run build.');
  }
  if (normalize(diskClient) !== normalize(clientCode)) {
    throw new Error('lib/client.js is missing or out of date. Run npm run build.');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    if (process.argv.includes('--check')) {
      await checkArtifacts();
      console.log('lib/index.js and lib/client.js match source.');
    } else {
      await buildArtifacts({ write: true });
      console.log('Built lib/index.js and lib/client.js.');
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
