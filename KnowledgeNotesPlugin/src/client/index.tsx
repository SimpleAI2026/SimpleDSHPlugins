import type { Context } from '@deepseek-ai/cordis';
import { createElement } from 'react';
import { KnowledgeWorkbench } from './KnowledgeWorkbench.tsx';
import styles from './styles.css';

export const PANEL_KEY = 'knowledge-notes';
export const PANEL_LABEL = '知识库笔记';
export const name = 'knowledge-notes-client';
export const inject = ['slots'];

interface ClientSlots {
  inject(name: string, factory: () => (() => void) | void): void;
  register(registration: Record<string, unknown>, component: unknown): () => void;
}

interface LayoutService {
  selectPanel(panelId: string | null): void;
}

const STYLE_ID = 'dsh-knowledge-notes-plugin-style';

function installStyle(): () => void {
  if (typeof document === 'undefined') return () => {};
  let tag = document.getElementById(STYLE_ID);
  if (!tag) {
    tag = document.createElement('style');
    tag.id = STYLE_ID;
    tag.dataset.plugin = 'dsh-knowledge-notes-plugin';
    document.head.appendChild(tag);
  }
  tag.textContent = styles;
  return () => {
    tag?.remove();
  };
}

function NotesIcon({ size }: { size?: number }) {
  const px = size ?? 16;
  return createElement(
    'svg',
    { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true },
    createElement('path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20' }),
    createElement('path', { d: 'M8 7h6' }),
    createElement('path', { d: 'M8 11h8' }),
  );
}

export function apply(ctx: Context): void {
  const slots = (ctx as unknown as { slots: ClientSlots }).slots;
  const returnToChat = () => {
    const layout = (ctx as unknown as { get?(k: string): unknown }).get?.('layout') as LayoutService | undefined;
    layout?.selectPanel(null);
  };

  const Panel = () => <KnowledgeWorkbench onReturnToChat={returnToChat} />;

  ctx.effect(() => installStyle());

  slots.inject('main', () => slots.register({ name: 'main', key: PANEL_KEY, order: 0 }, Panel));
  slots.inject('sidebar.panellist', () =>
    slots.register({ name: 'sidebar.panellist', id: PANEL_KEY, order: 35, label: () => PANEL_LABEL }, NotesIcon),
  );
}

export default { name, inject, apply };
