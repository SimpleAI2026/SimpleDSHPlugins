import { createElement, createRef, useId, useState, type KeyboardEvent } from 'react';
import curated from '../data/curated.json';
import mcpSnapshot from '../data/mcp-repositories.json';
import mcpTopics from '../data/mcp-topics.json';
import skillSnapshot from '../data/skill-repositories.json';
import skillTopics from '../data/skill-topics.json';
import modelLeaderboardsSnapshot from '../data/model-leaderboards.json';
import { CuratedMarket } from './CuratedMarket.tsx';
import { BackIcon } from './MarketViews.tsx';
import { ModelLeaderboards } from './ModelLeaderboards.tsx';
import { RepositoryMarket } from './RepositoryMarket.tsx';
import type { ModelLeaderboardsSnapshot } from './modelLeaderboardsData.ts';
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
const MARKETS = [['curated', PANEL_LABEL], ['skill', 'Skill 市场'], ['mcp', 'MCP 市场'], ['models', '模型排行']] as const;
type Market = (typeof MARKETS)[number][0];
const REPOSITORY_MARKETS = {
  skill: { ...skillSnapshot, topics: skillTopics, noun: 'Skill 仓库' },
  mcp: { ...mcpSnapshot, topics: mcpTopics, noun: 'MCP 仓库' },
};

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
    const id = useId();
    const [market, setMarket] = useState<Market>('curated');
    const [visited, setVisited] = useState(() => new Set<Market>(['curated']));
    const [beforeHide] = useState(() => new Map(MARKETS.map(([tab]) => [tab, createRef<() => void>()])));
    const switchMarket = (next: Market) => {
      if (next === market) return;
      beforeHide.get(market)?.current?.();
      setVisited((previous) => previous.has(next) ? previous : new Set([...previous, next]));
      setMarket(next);
    };
    const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
      let target: number;
      switch (event.key) {
        case 'ArrowLeft': target = (index + MARKETS.length - 1) % MARKETS.length; break;
        case 'ArrowRight': target = (index + 1) % MARKETS.length; break;
        case 'Home': target = 0; break;
        case 'End': target = MARKETS.length - 1; break;
        default: return;
      }
      const [next] = MARKETS[target]!;
      event.preventDefault();
      switchMarket(next);
      event.currentTarget.ownerDocument.getElementById(`${id}-tab-${next}`)?.focus({ preventScroll: true });
    };

    return (
      <div className="s500-panel-host">
        <header className="s500-panel-header">
          <div className="s500-header">
            <h2 className="s500-title">{PANEL_LABEL}</h2>
            {canReturn() && <button type="button" className="s500-back" onClick={returnToChat}><BackIcon />返回对话</button>}
          </div>
          <div className="s500-filter-tabs s500-market-tabs" role="tablist" aria-label="市场榜单">
            {MARKETS.map(([tab, label], index) => (
              <button key={tab} type="button" role="tab" id={`${id}-tab-${tab}`} aria-controls={`${id}-panel-${tab}`}
                aria-selected={market === tab} tabIndex={market === tab ? 0 : -1}
                onClick={() => switchMarket(tab)} onKeyDown={(event) => onTabKey(event, index)}>{label}</button>
            ))}
          </div>
        </header>
        {MARKETS.map(([tab]) => (
          <section key={tab} className="s500-market-page" role="tabpanel" id={`${id}-panel-${tab}`}
            aria-labelledby={`${id}-tab-${tab}`} hidden={market !== tab} inert={market !== tab}>
            {tab === 'curated' ? (
              <CuratedMarket {...data} active={market === tab} beforeHide={beforeHide.get(tab)!} getPluginManager={getPluginManager} />
            ) : tab === 'models' ? (
              visited.has(tab) && <ModelLeaderboards snapshot={modelLeaderboardsSnapshot as unknown as ModelLeaderboardsSnapshot} active={market === tab} beforeHide={beforeHide.get(tab)!} />
            ) : (
              visited.has(tab) && <RepositoryMarket {...REPOSITORY_MARKETS[tab]} active={market === tab} beforeHide={beforeHide.get(tab)!} />
            )}
          </section>
        ))}
      </div>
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
