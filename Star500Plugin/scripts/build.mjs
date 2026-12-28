import { build } from 'esbuild';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

// 平台共享模块：Client bundle 必须外置，由 DSH Web Shell 的模块表提供。
export const PLATFORM_EXTERNALS = ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis'];

function createPurityPlugin() {
  return {
    name: 'dsh-client-bundle-purity',
    setup(builder) {
      builder.onResolve({ filter: /^(@deepseek-ai\/|react($|\/)|react-dom($|\/))/ }, (args) => {
        if (PLATFORM_EXTERNALS.includes(args.path)) return { path: args.path, external: true };
        return {
          errors: [{ text: `Client bundle purity gate: "${args.path}" is not a platform module. Use import type for types.` }],
        };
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
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.json': 'json' },
    plugins: [createPurityPlugin()],
    logLevel: 'warning',
  });

  const clientBody = clientResult.outputFiles[0].text;
  const wrappedClient = [
    '// Generated from src/client/index.tsx. Do not edit; run npm run build.',
    `window.__ModuleLoader__.load({ id: ${JSON.stringify(manifest.name)}, factory: (require) => {`,
    'var module = { exports: {} }; var exports = module.exports; var navigator = typeof globalThis.navigator === "object" ? globalThis.navigator : { userAgent: "" };',
    clientBody,
    'return module.exports; } });',
    '',
  ].join('\n');

  const hostCode = hostResult.outputFiles[0].text;
  const [echartsLicense, echartsNotice] = await Promise.all([
    readFile(join(root, 'node_modules/echarts/LICENSE'), 'utf8'),
    readFile(join(root, 'node_modules/echarts/NOTICE'), 'utf8'),
  ]);

  if (write) {
    await rm(join(root, 'lib'), { recursive: true, force: true });
    await mkdir(join(root, 'lib'), { recursive: true });
    await writeFile(join(root, 'lib/index.js'), hostCode, 'utf8');
    await writeFile(join(root, 'lib/client.js'), wrappedClient, 'utf8');
    await writeFile(join(root, 'lib/ECHARTS-LICENSE'), echartsLicense, 'utf8');
    await writeFile(join(root, 'lib/ECHARTS-NOTICE'), echartsNotice, 'utf8');
  }

  return { hostCode, clientCode: wrappedClient, echartsLicense, echartsNotice };
}

export async function checkArtifacts() {
  const { hostCode, clientCode, echartsLicense, echartsNotice } = await buildArtifacts({ write: false });
  const normalize = (s) => s.replace(/\r\n/g, '\n');
  const [diskHost, diskClient, diskLicense, diskNotice] = await Promise.all([
    readFile(join(root, 'lib/index.js'), 'utf8').catch(() => ''),
    readFile(join(root, 'lib/client.js'), 'utf8').catch(() => ''),
    readFile(join(root, 'lib/ECHARTS-LICENSE'), 'utf8').catch(() => ''),
    readFile(join(root, 'lib/ECHARTS-NOTICE'), 'utf8').catch(() => ''),
  ]);
  if (normalize(diskHost) !== normalize(hostCode)) throw new Error('lib/index.js is missing or out of date. Run npm run build.');
  if (normalize(diskClient) !== normalize(clientCode)) throw new Error('lib/client.js is missing or out of date. Run npm run build.');
  if (normalize(diskLicense) !== normalize(echartsLicense)) throw new Error('lib/ECHARTS-LICENSE is missing or out of date. Run npm run build.');
  if (normalize(diskNotice) !== normalize(echartsNotice)) throw new Error('lib/ECHARTS-NOTICE is missing or out of date. Run npm run build.');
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
