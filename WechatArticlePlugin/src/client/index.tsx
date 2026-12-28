import type { Context } from '@deepseek-ai/cordis';
import { createElement } from 'react';
import { WechatWorkbench } from './WechatWorkbench.tsx';
import styles from './styles.css';

export const PANEL_KEY = 'wechat-article';
export const PANEL_LABEL = '公众号排版';
export const name = 'wechat-article-client';
export const inject = ['slots'];

interface ClientSlots {
  inject(name: string, factory: () => (() => void) | void): void;
  register(registration: Record<string, unknown>, component: unknown): () => void;
}

interface LayoutService {
  selectPanel(panelId: string | null): void;
}

const STYLE_ID = 'dsh-wechat-article-plugin-style';

function installStyle(): () => void {
  if (typeof document === 'undefined') return () => {};
  let tag = document.getElementById(STYLE_ID);
  if (!tag) {
    tag = document.createElement('style');
    tag.id = STYLE_ID;
    tag.dataset.plugin = 'dsh-wechat-article-plugin';
    document.head.appendChild(tag);
  }
  tag.textContent = styles;
  return () => {
    tag?.remove();
  };
}

function ArticleIcon({ size }: { size?: number }) {
  const px = size ?? 16;
  return createElement(
    'svg',
    { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true },
    createElement('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }),
    createElement('polyline', { points: '14 2 14 8 20 8' }),
    createElement('line', { x1: 16, y1: 13, x2: 8, y2: 13 }),
    createElement('line', { x1: 16, y1: 17, x2: 8, y2: 17 }),
  );
}

export function apply(ctx: Context): void {
  const slots = (ctx as unknown as { slots: ClientSlots }).slots;
  const returnToChat = () => {
    const layout = (ctx as unknown as { get?(k: string): unknown }).get?.('layout') as LayoutService | undefined;
    layout?.selectPanel(null);
  };

  const Panel = () => <WechatWorkbench onReturnToChat={returnToChat} />;

  ctx.effect(() => installStyle());

  slots.inject('main', () => slots.register({ name: 'main', key: PANEL_KEY, order: 0 }, Panel));
  slots.inject('sidebar.panellist', () =>
    slots.register({ name: 'sidebar.panellist', id: PANEL_KEY, order: 36, label: () => PANEL_LABEL }, ArticleIcon),
  );
}

export default { name, inject, apply };
