import { build } from 'esbuild';

/** 把纯 TS 模块打成无外部依赖的 ESM 并通过 data URL 导入，供 node:test 直接验证源码。 */
export async function loadBundled(entryPath) {
  const result = await build({
    entryPoints: [entryPath],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    write: false,
    logLevel: 'silent',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
