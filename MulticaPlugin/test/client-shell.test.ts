import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import React from 'react';
import type { Context } from '@deepseek-ai/cordis';
import { buildArtifacts } from '../scripts/build.mjs';

const require = createRequire(import.meta.url);

interface Registration {
  name: string;
  key?: string;
  id?: string;
  component: unknown;
}

interface ClientExports {
  apply(ctx: Context): void;
}

test('real Client bundle registers slots, installs styles, and cleans up', async (t: TestContext) => {
  const artifacts = await buildArtifacts({ write: false });
  const dom = new JSDOM('<html><head></head><body></body></html>', { url: 'http://localhost/' });
  const registrations: Registration[] = [];
  const disposers: Array<(() => void) | void> = [];
  const secondDisposers: Array<(() => void) | void> = [];
  const slots = {
    inject(_name: string, factory: () => (() => void) | void) { disposers.push(factory()); },
    register(registration: Omit<Registration, 'component'>, component: unknown) {
      registrations.push({ ...registration, component });
      return () => {};
    },
  };
  const ctx = {
    slots,
    get: () => undefined,
    effect(setup: () => (() => void) | void) { disposers.push(setup()); },
  } as unknown as Context;
  let clientFactory: ((require: (id: string) => unknown) => ClientExports) | undefined;
  const browserWindow = dom.window as unknown as Record<string, unknown>;
  browserWindow.__ModuleLoader__ = {
    load: (registration: { factory: typeof clientFactory }) => { clientFactory = registration.factory; },
  };
  const context = createContext({ window: dom.window, document: dom.window.document, console, setTimeout, clearTimeout });
  new Script(artifacts.clientCode).runInContext(context);
  assert.ok(clientFactory);
  const client = clientFactory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    throw new Error(`Unexpected external ${id}`);
  });
  client.apply(ctx);
  t.after(() => {
    secondDisposers.forEach((dispose) => dispose?.());
    disposers.forEach((dispose) => dispose?.());
    dom.window.close();
  });
  assert.deepEqual(registrations.map((entry) => entry.name).sort(), ['main', 'sidebar.panellist', ...Array.from({ length: 6 }, () => 'tool.call.toolview')].sort());
  assert.deepEqual(registrations.filter((entry) => entry.name === 'tool.call.toolview').map((entry) => entry.key).sort(), ['multica_inbox', 'multica_issue', 'multica_open', 'multica_run', 'multica_team', 'multica_workspace']);
  assert.equal(registrations.find((entry) => entry.name === 'main')?.key, 'multica');
  assert.equal(registrations.find((entry) => entry.name === 'sidebar.panellist')?.id, 'multica');
  const installedStyle = dom.window.document.getElementById('dsh-multica-plugin-style')!;
  installedStyle.textContent = 'stale-style';
  const secondCtx = {
    slots: {
      inject(_name: string, factory: () => (() => void) | void) { secondDisposers.push(factory()); },
      register: () => () => {},
    },
    get: () => undefined,
    effect(setup: () => (() => void) | void) { secondDisposers.push(setup()); },
  } as unknown as Context;
  client.apply(secondCtx);
  assert.notEqual(dom.window.document.getElementById('dsh-multica-plugin-style')?.textContent, 'stale-style', 'reapply refreshes the owned style content');
  disposers.forEach((dispose) => dispose?.());
  assert.ok(dom.window.document.getElementById('dsh-multica-plugin-style'), 'disposing the older instance preserves the newer instance style');
  secondDisposers.forEach((dispose) => dispose?.());
  assert.equal(dom.window.document.getElementById('dsh-multica-plugin-style'), null);
  assert.match(artifacts.clientCode, /data-layout/);
  assert.match(artifacts.clientCode, /pointer: coarse/);
  assert.match(artifacts.clientCode, /prefers-reduced-motion: reduce/);
});
