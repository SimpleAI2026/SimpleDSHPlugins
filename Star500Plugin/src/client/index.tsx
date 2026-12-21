import { createElement } from 'react';
import curated from '../data/curated.json';
import { CuratedMarket } from './CuratedMarket.tsx';
import type { CuratedPlugin, Purpose } from './filter.ts';
import { CURATED_CSS } from './styles.ts';
import type { PluginManagerRemote } from './install.ts';

// 仅声明本插件用到的最小 Cordis Context 形状，避免依赖未随包安装的类型。
interface Context {
  effect(fn: () => (() => void) | void, label?: string): void;
  [key: string]: any;
}

export const PANEL_KEY = 'star500-curated';
export const PANEL_LABEL = '精选插件';
const STYLE_ID = 'dsh-star500-plugin-style';

export const name = 'star500-client';
export const inject = ['slots'];

interface CuratedData {
  source: string;
  updatedAt?: string | null;
  plugins: CuratedPlugin[];
  purposes: Purpose[];
}

function installStyle(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (document.getElementById(STYLE_ID)) return () => {};
  const tag = document.createElement('style');
  tag.id = STYLE_ID;
  tag.dataset.plugin = 'dsh-star500-plugin';
  tag.textContent = CURATED_CSS;
  document.head.appendChild(tag);
  return () => {
    tag.remove();
  };
}

function StarIcon({ size }: { size?: number }) {
  const px = size ?? 16;
  return createElement(
    'svg',
    { width: px, height: px, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, focusable: false },
    createElement('path', {
      d: 'M8 1.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.4l-3.8 2 .7-4.3-3.1-3 4.3-.6L8 1.6z',
      stroke: 'currentColor',
      strokeWidth: 1.3,
      strokeLinejoin: 'round',
    }),
  );
}

export function apply(ctx: Context) {
  const data = curated as unknown as CuratedData;
  const slots = (ctx as any).slots;

  const getLayout = () => (ctx as any).get?.('layout');
  const canReturn = () => {
    const layout = getLayout();
    return Boolean(layout && typeof layout.selectPanel === 'function');
  };
  const returnToChat = () => {
    const layout = getLayout();
    if (!canReturn()) return;
    try {
      layout.selectPanel(null);
    } catch {
      /* layout unavailable */
    }
  };

  // pluginManager 是可选能力：不写进 inject，缺失时面板照常显示，安装按钮退回展示安装命令。
  const getPluginManager = (): PluginManagerRemote | undefined => {
    try {
      const remote = (ctx as any).get?.('remote.pluginManager') ?? (ctx as any).remote?.pluginManager;
      return remote && typeof remote.installBundle === 'function' ? (remote as PluginManagerRemote) : undefined;
    } catch {
      return undefined;
    }
  };

  function Panel() {
    return createElement(
      'div',
      { className: 's500-panel-host' },
      createElement(CuratedMarket, {
        plugins: data.plugins,
        purposes: data.purposes,
        source: data.source,
        updatedAt: data.updatedAt,
        getPluginManager,
        canReturn: canReturn(),
        onReturn: returnToChat,
      }),
    );
  }

  ctx.effect(() => installStyle(), 'star500: panel style');

  slots.inject('main', () => slots.register({ name: 'main', key: PANEL_KEY, order: 0 }, Panel));

  slots.inject('sidebar.panellist', () =>
    slots.register(
      { name: 'sidebar.panellist', id: PANEL_KEY, order: 31, label: () => PANEL_LABEL },
      StarIcon,
    ),
  );
}

export default { name, inject, apply };
