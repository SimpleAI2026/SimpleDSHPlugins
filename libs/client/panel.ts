import type { ComponentType, ReactNode } from 'react';
import { installStyle } from '../ui/style.ts';

interface PanelSlots {
  inject(name: string, factory: () => (() => void) | void): void;
  register(registration: Record<string, unknown>, component: unknown): () => void;
}

interface PanelContext {
  effect(factory: () => () => void): void;
  get?(key: string): unknown;
}

export interface PanelOptions {
  /** 插件包名，用于样式标签。 */
  plugin: string;
  panelKey: string;
  label: string;
  order: number;
  icon: ComponentType<{ size?: number }>;
  css: string;
  render: (returnToChat: () => void) => ReactNode;
}

/** 注册一个占据主区域的面板及其侧栏入口。 */
export function registerPanel(ctx: object, options: PanelOptions): void {
  const context = ctx as PanelContext & { slots: PanelSlots };
  const slots = context.slots;
  const returnToChat = () => {
    const layout = context.get?.('layout') as { selectPanel(panelId: string | null): void } | undefined;
    layout?.selectPanel(null);
  };
  const Panel = () => options.render(returnToChat);

  context.effect(() => installStyle({ id: `${options.plugin}-style`, plugin: options.plugin, css: options.css }));
  slots.inject('main', () => slots.register({ name: 'main', key: options.panelKey, order: 0 }, Panel));
  slots.inject('sidebar.panellist', () =>
    slots.register({ name: 'sidebar.panellist', id: options.panelKey, order: options.order, label: () => options.label }, options.icon),
  );
}
