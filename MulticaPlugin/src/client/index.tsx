import type { Context } from '@deepseek-ai/cordis';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShellProvider, MulticaShell } from './app/MulticaShell.tsx';
import { createHostClient } from './api/host-client.ts';
import { PanelIcon } from './ui/PanelIcon.tsx';
import { MulticaToolView } from './ui/MulticaToolView.tsx';
import { createUiIntentController } from './app/ui-intents.ts';
import type { UiIntent } from '../host/tools/ui-intents.ts';
import { LOCALE_NS, LocaleProvider, MulticaLocaleRuntime } from './app/locale.ts';
import styles from './styles.css';

export const PANEL_KEY = 'multica';
export const name = 'multica-client';
export const inject = ['slots', 'locale'];

interface SlotRegistration {
  name: string;
  key?: string;
  id?: string;
  order?: number;
  label?: () => string;
  locale?: string;
}

interface ClientSlots {
  inject(name: string, factory: () => (() => void) | void): void;
  register(registration: SlotRegistration, component: unknown): () => void;
}

interface LayoutService { selectPanel(panelId: string | null): void }

const styleOwners = new WeakMap<HTMLElement, Set<object>>();

function installStyle(): () => void {
  if (typeof document === 'undefined') return () => {};
  let tag = document.getElementById('dsh-multica-plugin-style');
  if (!tag) {
    tag = document.createElement('style');
    tag.id = 'dsh-multica-plugin-style';
    tag.dataset.plugin = 'dsh-multica-plugin';
    document.head.appendChild(tag);
  }
  tag.textContent = styles;
  const owner = {};
  let owners = styleOwners.get(tag);
  if (!owners) {
    owners = new Set<object>();
    styleOwners.set(tag, owners);
  }
  owners.add(owner);
  return () => {
    owners.delete(owner);
    if (owners.size === 0) tag.remove();
  };
}

export function apply(ctx: Context): void {
  const slots = (ctx as unknown as { slots: ClientSlots }).slots;
  const localeRuntime = new MulticaLocaleRuntime();
  localeRuntime.register(ctx);
  const queryClient = new QueryClient();
  const hostClient = createHostClient();
  const returnToChat = () => { const layout = ctx.get('layout') as unknown as LayoutService | undefined; layout?.selectPanel(null); };
  const layout = ctx.get('layout') as unknown as LayoutService | undefined;
  const pendingIntents: UiIntent[] = [];
  let navigate: (intent: UiIntent) => void = (intent) => { pendingIntents.push(intent); };
  const intents = createUiIntentController({
    call: hostClient.call,
    clientId: `multica-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    layoutAvailable: Boolean(layout),
    onIntent: (intent) => { layout?.selectPanel(PANEL_KEY); navigate(intent); },
  });
  const ToolView = (props: Record<string, unknown>) => <LocaleProvider runtime={localeRuntime}><MulticaToolView {...(props as { phase: string; toolName: string })} onIntentMetadata={intents.handleMetadata} /></LocaleProvider>;
  const Workbench = () => {
    const [intent, setIntent] = useState<UiIntent | null>(null);
    useEffect(() => {
      navigate = setIntent;
      return () => { navigate = (next) => { pendingIntents.push(next); }; };
    }, []);
    useEffect(() => {
      const next = pendingIntents.shift();
      if (next) setIntent(next);
    }, [intent]);
    return <LocaleProvider runtime={localeRuntime}><QueryClientProvider client={queryClient}><AppShellProvider><MulticaShell call={hostClient.call} onReturn={returnToChat} intent={intent} /></AppShellProvider></QueryClientProvider></LocaleProvider>;
  };

  ctx.effect(() => installStyle(), 'multica: styles');
  ctx.effect(() => () => { queryClient.clear(); localeRuntime.dispose(); }, 'multica: client cleanup');
  slots.inject('main', () => {
    intents.start();
    const dispose = slots.register({ name: 'main', key: PANEL_KEY, order: 0, locale: LOCALE_NS }, Workbench);
    return () => { intents.stop(); dispose(); };
  });
  for (const key of ['multica_open', 'multica_workspace', 'multica_issue', 'multica_inbox', 'multica_team', 'multica_run']) {
    slots.inject('tool.call.toolview', () => slots.register({ name: 'tool.call.toolview', key, locale: LOCALE_NS }, ToolView));
  }
  slots.inject('sidebar.panellist', () => slots.register({ name: 'sidebar.panellist', id: PANEL_KEY, order: 32, label: () => 'Multica' }, PanelIcon));
}

export { MulticaShell, AppShellProvider } from './app/MulticaShell.tsx';
export { QueryClient, QueryClientProvider } from '@tanstack/react-query';
export { LocaleProvider, MulticaLocaleRuntime } from './app/locale.ts';

export default { name, inject, apply };
