import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBundleText, checkBundles } from '../scripts/check-bundle.mjs';
import { buildArtifacts } from '../scripts/build.mjs';

async function validBundle() {
  return buildArtifacts({ write: false });
}

test('real build artifacts pass the bundle gate', async () => {
  assertBundleText(await validBundle());
  assert.equal(checkBundles(), true);
});

test('rejects Node and undeclared DSH imports in Client', async () => {
  for (const imported of ['node:fs', '@deepseek-ai/private-runtime']) {
    const bundle = await validBundle();
    bundle.clientCode += `\nrequire(${JSON.stringify(imported)});\n`;
    assert.throws(() => assertBundleText(bundle), imported === 'node:fs' ? /Node/ : /undeclared DSH/);
  }
});

test('rejects a missing loader and a bundled React runtime', async () => {
  const missingLoader = await validBundle();
  missingLoader.clientCode = 'module.exports = {};';
  assert.throws(() => assertBundleText(missingLoader), /ModuleLoader/);
  const secondReact = await validBundle();
  secondReact.clientCode += '\n__CLIENT_INTERNALS_DO_NOT_USE';
  assert.throws(() => assertBundleText(secondReact), /second React/);
});

test('rejects React in Host and Node in shared entries', async () => {
  const host = await validBundle();
  host.hostCode += '\nrequire("react");';
  assert.throws(() => assertBundleText(host), /Host bundle imports React/);
  const shared = await validBundle();
  shared.shared.domain += '\nimport x from "node:fs";';
  assert.throws(() => assertBundleText(shared), /runtime boundary|forbidden module/);
});
