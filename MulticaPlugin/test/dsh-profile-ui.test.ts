import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function loadComponents() {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: [
        "export { RuntimeDetailPage } from './overlays/packages/views/runtimes/components/runtime-detail-page.tsx';",
        "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
        "export { QueryClient, QueryClientProvider } from '@tanstack/react-query';",
      ].join('\n'),
    },
    tsconfig: path.resolve('tsconfig.json'),
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports as unknown as {
    RuntimeDetailPage: React.ComponentType<any>;
    LocaleProvider: React.ComponentType<any>;
    MulticaLocaleRuntime: new () => any;
    QueryClient: new (...args: any[]) => any;
    QueryClientProvider: React.ComponentType<any>;
  };
}

test('RuntimeDetailPage DSH install form requires bundle + explicit confirmation, calls runtime.installProfile and shows re-probe status', async (t) => {
  const { RuntimeDetailPage, LocaleProvider, MulticaLocaleRuntime, QueryClient, QueryClientProvider } = await loadComponents();
  for (const lang of ['en', 'zh-CN'] as const) {
    const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
    const previous = new Map<string, PropertyDescriptor | undefined>();
    for (const [key, value] of Object.entries({
      window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
      HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
      Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event,
      MouseEvent: dom.window.MouseEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    })) {
      previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  if (!(dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).attachEvent) {
    (dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).attachEvent = () => undefined;
    (dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).detachEvent = () => undefined;
  }

    const calls: Array<{ action: string; payload: Record<string, unknown> }> = [];
    const call = async (action: string, payload: Record<string, unknown>) => {
      calls.push({ action, payload });
      if (action === 'agent.list') return [];
      if (action === 'runtime.list') return [runtimeView];
      return { install: { installed: true, status: 'installed', reason: 'ok' }, probe: { status: 'offline' }, runtime: { status: 'offline' } };
    };
    const runtimeView = {
      id: crypto.randomUUID(), workspaceId: 'ws-1', machineId: 'm', machineName: 'Local', provider: 'dsh',
      executablePath: '/fake/dsh', cliVersion: 'dsh 0.3.0', status: 'unavailable',
      capabilities: { structuredEvents: false, resume: false, steering: false, modelCatalog: false, interrupt: false },
      models: [], modelError: '[missing-profile] multica profile missing', queuedRuns: 0, activeRuns: 0, workload: 'idle',
    };
    const localeRuntime = new MulticaLocaleRuntime();
    localeRuntime.setPreference(lang);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRoot(document.getElementById('root')!);
    try {
      await act(async () => {
        root.render(hWrap(LocaleProvider, { runtime: localeRuntime },
          hWrap(QueryClientProvider, { client: queryClient },
            React.createElement(RuntimeDetailPage, { runtime: runtimeView, locale: lang, call, workspaceId: 'ws-1' }))));
      });

      const section = document.querySelector('.multica-dsh-profile-setup')!;
      assert.ok(section, `install section rendered in ${lang}`);
      const input = section.querySelector('input[type="text"], input:not([type="checkbox"])') as HTMLInputElement;
      const checkbox = section.querySelector('input[type="checkbox"]') as HTMLInputElement;
      const submit = Array.from(section.querySelectorAll('button')).find((b) => b.textContent?.includes(lang === 'en' ? 'Install and re-probe' : '安装并重新检测')) as HTMLButtonElement;
      assert.ok(input && checkbox && submit);
      assert.equal(submit.disabled, true, 'submit disabled before confirmation');

      const propsOf = (el: Element) => {
        const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'))!;
        return (el as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key]!;
      };
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')?.set?.call(input, '/reviewed/local bundle');
      await act(async () => { propsOf(input).onChange?.({ target: input }); });
      assert.equal(submit.disabled, true, 'bundle alone still cannot submit without confirmation checkbox');
      assert.equal(calls.filter((entry) => entry.action === 'runtime.installProfile').length, 0, 'nothing sent before user confirms');

      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'checked')?.set?.call(checkbox, true);
      await act(async () => { propsOf(checkbox).onChange?.({ target: checkbox }); });
      assert.equal(submit.disabled, false, 'both bundle and confirmation enable submit');

      await act(async () => { submit.click(); await delay(30); });
      const installCalls = calls.filter((entry) => entry.action === 'runtime.installProfile');
      assert.equal(installCalls.length, 1, 'exactly one install request sent on explicit click');
      assert.deepEqual(installCalls[0]!.payload, { id: runtimeView.id, bundle: '/reviewed/local bundle', confirm: true });
      assert.ok(document.body.textContent?.includes(lang === 'en' ? 'offline' : 'offline'));
      const regressions: string[] = [];
      if (checkbox.checked) regressions.push('install confirmation survives an offline result');
      if (!submit.disabled) regressions.push('offline result allows install without a fresh confirmation');
      const runtimeB = { ...runtimeView, id: crypto.randomUUID() };
      await act(async () => {
        root.render(hWrap(LocaleProvider, { runtime: localeRuntime },
          hWrap(QueryClientProvider, { client: queryClient },
            React.createElement(RuntimeDetailPage, { runtime: runtimeB, locale: lang, call, workspaceId: 'ws-1' }))));
      });
      const nextSection = document.querySelector('.multica-dsh-profile-setup')!;
      const nextInput = nextSection.querySelector('input[type="text"], input:not([type="checkbox"])') as HTMLInputElement;
      const nextCheckbox = nextSection.querySelector('input[type="checkbox"]') as HTMLInputElement;
      if (nextInput.value) regressions.push('runtime switch preserves the previous bundle');
      if (nextCheckbox.checked) regressions.push('runtime switch preserves confirmation');
      assert.deepEqual(regressions, []);
    } finally {
      await act(async () => { root.unmount(); });
      queryClient.clear();
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete (globalThis as Record<string, unknown>)[key];
      }
    }
  }
});

function hWrap(Component: React.ComponentType<any>, props: Record<string, unknown>, ...children: React.ReactNode[]) {
  return React.createElement(Component, props, ...children);
}
