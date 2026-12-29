import { useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { EmptyState } from '../../../libs/ui/controls.tsx';
import {
  ALL_CATEGORY,
  categoryCounts,
  filterPlugins,
  isSafeHttpUrl,
  type CuratedPlugin,
  type Purpose,
} from './filter.ts';
import { installInfoFor, runInstall, type InstallOutcome, type PluginManagerRemote } from './install.ts';
import { useMarketLayout } from './layout.ts';
import { ExternalLink, MarketCard, MarketDialog, MarketToolbar, PromptCopyFeedback, StarCount, usePromptCopyFeedback, type ViewMode } from './MarketViews.tsx';
import { pluginUsagePrompt } from './promptActions.ts';

export interface CuratedMarketProps {
  plugins: readonly CuratedPlugin[];
  purposes: readonly Purpose[];
  source: string;
  updatedAt?: string | null;
  active: boolean;
  beforeHide: RefObject<(() => void) | null>;
  /** 返回 DSH 的 pluginManager Remote；不可用时返回 undefined。 */
  getPluginManager?: () => PluginManagerRemote | undefined;
}

type InstallState =
  | { phase: 'idle' }
  | { phase: 'confirm' }
  | { phase: 'running' }
  | { phase: 'done'; outcome: InstallOutcome; collapsed?: boolean };

const IDLE: InstallState = { phase: 'idle' };

function installMessagePresentation(outcome: InstallOutcome): { className: string; role: 'status' | 'alert' } {
  if (outcome.kind === 'installed') return { className: 'is-ok', role: 'status' };
  if (outcome.kind === 'failed') return { className: 'is-error', role: 'alert' };
  return { className: 'is-status', role: 'status' };
}

function CopyCommandButton({ command }: { command: string }) {
  const feedbackId = useId();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      const writeText = navigator.clipboard?.writeText;
      if (typeof writeText !== 'function') throw new Error('Clipboard writeText unavailable');
      await writeText.call(navigator.clipboard, command);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };
  return (
    <>
      <button type="button" className="s500-install-copy" aria-describedby={status === 'failed' ? feedbackId : undefined}
        onClick={() => void copy()}>
        {status === 'copied' ? '已复制' : '复制'}
      </button>
      {status === 'failed' ? (
        <span id={feedbackId} className="s500-copy-error" role="status">复制失败，请手动选择命令</span>
      ) : null}
    </>
  );
}

function InstallPanel({
  plugin,
  state,
  managerAvailable,
  onConfirm,
  onCancel,
}: {
  plugin: CuratedPlugin;
  state: InstallState;
  managerAvailable: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const info = installInfoFor(plugin.id);
  const outcome = state.phase === 'done' ? state.outcome : null;
  const message = outcome ? installMessagePresentation(outcome) : null;
  const showCommands = !managerAvailable || (outcome !== null && outcome.kind !== 'installed');
  return (
    <div className="s500-install-panel" role="group" aria-label={`${plugin.name} 的安装`}>
      {!info ? (
        <p className="s500-install-msg is-error">没有记录该插件的安装来源，请到「GitHub 仓库」查看安装方式。</p>
      ) : (
        <>
          {managerAvailable && state.phase === 'confirm' ? (
            <>
              <p className="s500-install-msg">
                将通过 DSH 插件管理安装 <code>{info.installSpec}</code> 到当前 profile。安装插件会在本机运行第三方代码，请确认来源可信。
              </p>
              <div className="s500-install-actions">
                <button type="button" className="s500-install-confirm" onClick={onConfirm}>
                  确认安装
                </button>
                <button type="button" className="s500-install-cancel" onClick={onCancel}>
                  取消
                </button>
              </div>
            </>
          ) : null}
          {state.phase === 'running' ? (
            <p className="s500-install-msg" role="status">
              正在安装 <code>{info.installSpec}</code>…
            </p>
          ) : null}
          {outcome && message ? (
            <p className={`s500-install-msg ${message.className}`} role={message.role}>
              {outcome.kind === 'installed'
                ? `已安装${outcome.bundle ? ` ${outcome.bundle}` : ''}${outcome.version ? `@${outcome.version}` : ''}。${
                    outcome.restartRequired ? '需要重启 DSH 后生效。' : ''
                  }`
                : outcome.message}
            </p>
          ) : null}
          {!managerAvailable && state.phase === 'confirm' ? (
            <p className="s500-install-msg">当前环境没有可用的插件安装接口，未执行安装。请复制下面的安装命令手动安装。</p>
          ) : null}
          {showCommands ? (
            <ul className="s500-install-cmds">
              {info.installCommands.map((cmd) => (
                <li key={cmd}>
                  <code>{cmd}</code>
                  <CopyCommandButton command={cmd} />
                </li>
              ))}
            </ul>
          ) : null}
          {state.phase === 'done' || (!managerAvailable && state.phase === 'confirm') ? (
            <div className="s500-install-actions">
              {managerAvailable && outcome && outcome.kind !== 'installed' ? (
                <button type="button" className="s500-install-confirm" onClick={onConfirm}>
                  重试安装
                </button>
              ) : null}
              <button type="button" className="s500-install-cancel" onClick={onCancel}>
                关闭
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}


const INSTALL_SOURCE_LABEL: Record<string, string> = {
  npm: 'npm 预构建包',
  release: 'GitHub Release 预构建包',
  github: 'GitHub 源码',
};

function PluginDetailModal({
  plugin,
  returnFocusTo,
  onClose,
}: {
  plugin: CuratedPlugin;
  returnFocusTo: HTMLElement | null;
  onClose: () => void;
}) {
  const info = installInfoFor(plugin.id);

  return (
    <MarketDialog entry={plugin} opener={returnFocusTo} onClose={onClose}>
          <div className="s500-modal-meta">
            <span className="s500-tag">{plugin.category}</span>
            <StarCount stars={plugin.stars} exact />
          </div>

          <section className="s500-modal-section">
            <h4 className="s500-modal-label">简介</h4>
            <p className="s500-modal-desc">{plugin.description}</p>
          </section>

          <dl className="s500-modal-fields">
            <div>
              <dt>Star 排名</dt>
              <dd>#{plugin.rank}</dd>
            </div>
            <div>
              <dt>分类</dt>
              <dd>{plugin.category}</dd>
            </div>
            <div>
              <dt>GitHub Stars</dt>
              <dd>{plugin.stars.toLocaleString('en-US')}</dd>
            </div>
            <div>
              <dt>插件 ID</dt>
              <dd>
                <code>{plugin.id}</code>
              </dd>
            </div>
            <div className="s500-modal-field-wide">
              <dt>仓库地址</dt>
              <dd>
                {isSafeHttpUrl(plugin.repoUrl) ? (
                  <ExternalLink href={plugin.repoUrl} name={plugin.name} showUrl />
                ) : (
                  plugin.repoUrl || '—'
                )}
              </dd>
            </div>
            {info ? (
              <>
                <div>
                  <dt>安装来源</dt>
                  <dd>{INSTALL_SOURCE_LABEL[info.installSource] ?? info.installSource}</dd>
                </div>
                <div>
                  <dt>安装标识</dt>
                  <dd>
                    <code>{info.installSpec}</code>
                  </dd>
                </div>
              </>
            ) : null}
          </dl>

          <section className="s500-modal-section">
            <h4 className="s500-modal-label">安装命令</h4>
            {info && info.installCommands.length > 0 ? (
              <ul className="s500-install-cmds">
                {info.installCommands.map((cmd) => (
                  <li key={cmd}>
                    <code>{cmd}</code>
                    <CopyCommandButton command={cmd} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="s500-install-msg">没有记录该插件的安装命令，请到「GitHub 仓库」查看安装方式。</p>
            )}
          </section>
    </MarketDialog>
  );
}

function PluginCard({
  plugin,
  purposeNames,
  state,
  managerAvailable,
  onState,
  onConfirm,
  onOpenDetail,
}: {
  plugin: CuratedPlugin;
  purposeNames: ReadonlyMap<string, string>;
  state: InstallState;
  managerAvailable: boolean;
  onState: (state: InstallState) => void;
  onConfirm: () => void;
  onOpenDetail: (plugin: CuratedPlugin, card: HTMLElement) => void;
}) {
  const installed = state.phase === 'done' && state.outcome.kind === 'installed';
  const expanded = state.phase !== 'idle' && !(state.phase === 'done' && state.collapsed);
  const closeInstall = () => onState(installed ? { ...state, collapsed: true } : IDLE);
  const onInstallClick = () => {
    if (state.phase === 'running') return;
    if (expanded) closeInstall();
    else onState(installed ? { ...state, collapsed: false } : { phase: 'confirm' });
  };
  const usagePrompt = pluginUsagePrompt(plugin, installInfoFor(plugin.id));
  const promptCopy = usePromptCopyFeedback();

  return (
    <MarketCard entry={plugin} description={plugin.description} href={plugin.repoUrl}
      onOpen={(card) => onOpenDetail(plugin, card)}
      actions={(
        <>
          <button
            type="button"
            className="s500-card-action-btn s500-prompt-copy"
            disabled={!usagePrompt}
            aria-describedby={promptCopy.describedByFor('usage')}
            onClick={() => { if (usagePrompt) void promptCopy.copyPrompt('usage', usagePrompt); }}
          >
            {promptCopy.isCopied('usage') ? '已复制' : '使用提示词'}
          </button>
          <button
            type="button"
            className={`s500-card-action-btn s500-install${installed ? ' is-installed' : ''}`}
            aria-label={`${installed ? '已安装' : '安装'} ${plugin.name}`}
            aria-expanded={expanded}
            disabled={state.phase === 'running'}
            onClick={onInstallClick}
          >
            {installed ? '已安装' : state.phase === 'running' ? '安装中…' : '安装'}
          </button>
        </>
      )}
      meta={(
        <>
          <span className="s500-tag">{plugin.category}</span>
          <span className="s500-purposes" aria-label="用途">
            {plugin.purposes.map((id) => <span key={id}>{purposeNames.get(id)}</span>)}
          </span>
        </>
      )}>
      <PromptCopyFeedback state={promptCopy.state} feedbackId={promptCopy.feedbackId} />
      {expanded ? (
        <InstallPanel
          plugin={plugin}
          state={state}
          managerAvailable={managerAvailable}
          onConfirm={onConfirm}
          onCancel={closeInstall}
        />
      ) : null}
    </MarketCard>
  );
}

const FILTER_TABS = [['purpose', '用途'], ['category', '市场分类']] as const;
type FilterTab = (typeof FILTER_TABS)[number][0];

export function CuratedMarket({ plugins, purposes, source, updatedAt, active, beforeHide, getPluginManager }: CuratedMarketProps) {
  const [category, setCategory] = useState<string>(ALL_CATEGORY);
  const [purpose, setPurpose] = useState('');
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('purpose');
  const [mode, setMode] = useState<ViewMode>('card');
  const [detail, setDetail] = useState<CuratedPlugin | null>(null);
  const closeDetail = useCallback(() => setDetail(null), []);
  const [installs, setInstalls] = useState<ReadonlyMap<string, InstallState>>(() => new Map());
  const latestInstalls = useRef(installs);
  const inFlight = useRef(new Set<string>());
  const mounted = useRef(false);
  const detailOpener = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const resultCount = useRef<HTMLSpanElement>(null);
  const filterId = useId();

  const categories = useMemo(() => categoryCounts(plugins), [plugins]);
  const purposeNames = useMemo(() => new Map(purposes.map(({ id, label }) => [id, label])), [purposes]);
  const visible = useMemo(() => filterPlugins(plugins, { category, purpose, query }), [plugins, category, purpose, query]);
  const capture = useMarketLayout(mode, visible, filterTab, root, grid, toolbar, active);
  useImperativeHandle(beforeHide, () => () => { capture(true); closeDetail(); });

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const manager = () => {
    try {
      return getPluginManager?.();
    } catch {
      return undefined;
    }
  };
  const managerAvailable = active && Boolean(manager()); // Look up the local Remote facade, not its install state.
  const recordInstall = (id: string, state: InstallState) => {
    const next = new Map(latestInstalls.current);
    if (state.phase === 'idle') next.delete(id);
    else next.set(id, state);
    latestInstalls.current = next;
    setInstalls(next);
  };
  const confirmInstall = async (id: string, expected: InstallState) => {
    const spec = installInfoFor(id)?.installSpec;
    if (!spec || inFlight.current.has(id) || latestInstalls.current.get(id) !== expected) return;
    inFlight.current.add(id); // Synchronous: duplicate events can precede React's disabled button.
    recordInstall(id, { phase: 'running' });
    try {
      const outcome = await runInstall(manager(), spec);
      if (mounted.current) recordInstall(id, { phase: 'done', outcome });
    } finally {
      inFlight.current.delete(id);
    }
  };

  const selectCategory = (value: string) => {
    if (value === category) return;
    capture();
    setCategory(value);
  };
  const selectPurpose = (value: string) => {
    if (value === purpose) return;
    capture();
    setPurpose(value);
  };
  const selectFilterTab = (tab: FilterTab) => {
    if (tab === filterTab) return;
    capture();
    setFilterTab(tab);
  };
  const onFilterKey = (event: ReactKeyboardEvent<HTMLButtonElement>, tab: FilterTab) => {
    let next: FilterTab;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': next = tab === 'purpose' ? 'category' : 'purpose'; break;
      case 'Home': next = 'purpose'; break;
      case 'End': next = 'category'; break;
      default: return;
    }
    event.preventDefault();
    selectFilterTab(next);
    event.currentTarget.ownerDocument.getElementById(`${filterId}-tab-${next}`)?.focus({ preventScroll: true });
  };
  const keepResultFocus = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
      resultCount.current?.focus({ preventScroll: true });
    }
  };
  const selectMode = (value: typeof mode) => {
    if (value === mode) return;
    capture();
    setMode(value);
  };

  return (
    <div className="s500-root" ref={root}>
      <p className="s500-subtitle">
        GitHub Stars &gt; 500 的 DeepSeek Harness 插件，共 {plugins.length} 个，按 Star 排名排列。数据来源：{source}
        {updatedAt ? `，更新时间：${updatedAt}` : ''}
      </p>

      <MarketToolbar active={active} toolbar={toolbar} search={search} label="搜索插件，按名称或描述" query={query} mode={mode}
        onQuery={(next) => { capture(); setQuery(next); }} onMode={selectMode} />

      <div className="s500-filters">
        <div className="s500-filter-tabs" role="tablist" aria-label="插件筛选">
          {FILTER_TABS.map(([tab, label]) => (
            <button key={tab} type="button" role="tab" id={`${filterId}-tab-${tab}`}
              aria-controls={`${filterId}-panel-${tab}`} aria-selected={filterTab === tab}
              tabIndex={filterTab === tab ? 0 : -1}
              onClick={() => selectFilterTab(tab)} onKeyDown={(event) => onFilterKey(event, tab)}>
              {label}
            </button>
          ))}
        </div>
        {FILTER_TABS.map(([tab]) => (
          <div key={tab} role="tabpanel" id={`${filterId}-panel-${tab}`}
            aria-labelledby={`${filterId}-tab-${tab}`} hidden={filterTab !== tab}>
            {filterTab === tab && (tab === 'purpose' ? (
              <div className="s500-filter-options">
                {[{ id: '', label: '全部用途' }, ...purposes].map(({ id, label }) => (
                  <button key={id} type="button" className="s500-chip" data-purpose={id}
                    aria-pressed={purpose === id} onClick={() => selectPurpose(id)}>{label}</button>
                ))}
              </div>
            ) : (
              <>
                <p className="s500-filter-note">括号内为榜单总数</p>
                <div className="s500-filter-options">
                  {[{ category: ALL_CATEGORY, count: plugins.length }, ...categories].map((c) => (
                    <button key={c.category} type="button" className="s500-chip"
                      aria-pressed={category === c.category} onClick={() => selectCategory(c.category)}>
                      {c.category || '全部'}（{c.count}）
                    </button>
                  ))}
                </div>
              </>
            ))}
          </div>
        ))}
      </div>

      <div className="s500-results-summary">
        <span className="s500-count" ref={resultCount} tabIndex={-1} aria-live="polite" aria-atomic="true">
          当前显示 {visible.length} 个精选插件
        </span>
        {purpose && (
          <button type="button" className="s500-clear-filter" aria-label={`移除用途：${purposeNames.get(purpose)}`}
            onClick={(event) => { keepResultFocus(event); selectPurpose(''); }}>
            用途：{purposeNames.get(purpose)} <span aria-hidden="true">×</span>
          </button>
        )}
        {category && (
          <button type="button" className="s500-clear-filter" aria-label={`移除市场分类：${category}`}
            onClick={(event) => { keepResultFocus(event); selectCategory(ALL_CATEGORY); }}>
            市场分类：{category} <span aria-hidden="true">×</span>
          </button>
        )}
      </div>

      <div className="s500-grid" data-view={mode} ref={grid}>
        {visible.map((p) => {
          const state = installs.get(p.id) ?? IDLE;
          return (
            <PluginCard
              key={p.id}
              plugin={p}
              purposeNames={purposeNames}
              state={state}
              managerAvailable={managerAvailable}
              onState={(next) => {
                if (!inFlight.current.has(p.id)) recordInstall(p.id, next);
              }}
              onConfirm={() => void confirmInstall(p.id, state)}
              onOpenDetail={(plugin, card) => {
                detailOpener.current = card;
                setDetail(plugin);
              }}
            />
          );
        })}
      </div>
      {visible.length === 0 ? (
        <EmptyState
          className="s500-empty"
          titleAs="p"
          title={'没有匹配的插件'}
          action={
              <button type="button" className="s500-clear-filter" onClick={(event) => {
                if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
                  search.current?.focus({ preventScroll: true });
                }
                capture();
                setQuery('');
                setPurpose('');
                setCategory(ALL_CATEGORY);
              }}>清除搜索与筛选</button>
          }
        />
      ) : null}

      {active && detail ? (
        <PluginDetailModal plugin={detail} returnFocusTo={detailOpener.current} onClose={closeDetail} />
      ) : null}
    </div>
  );
}
