import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import {
  ALL_CATEGORY,
  categoryCounts,
  filterPlugins,
  formatStars,
  isSafeHttpUrl,
  type CuratedPlugin,
  type Purpose,
} from './filter.ts';
import { installInfoFor, runInstall, type InstallOutcome, type PluginManagerRemote } from './install.ts';
import { useMarketLayout } from './layout.ts';

export interface CuratedMarketProps {
  plugins: readonly CuratedPlugin[];
  purposes: readonly Purpose[];
  source: string;
  updatedAt?: string | null;
  canReturn: boolean;
  onReturn: () => void;
  /** 返回 DSH 的 pluginManager Remote；不可用时返回 undefined。 */
  getPluginManager?: () => PluginManagerRemote | undefined;
}

function ExternalLink({ href, label, name }: { href: string; label: string; name: string }) {
  if (!href || !isSafeHttpUrl(href)) return null;
  return (
    <a className="s500-link" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} 的${label}`}>
      {label} ↗
    </a>
  );
}

type InstallState =
  | { phase: 'idle' }
  | { phase: 'confirm' }
  | { phase: 'running' }
  | { phase: 'done'; outcome: InstallOutcome; collapsed?: boolean };

const IDLE: InstallState = { phase: 'idle' };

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
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(cmd);
    } catch {
      setCopied(null);
    }
  };
  const outcome = state.phase === 'done' ? state.outcome : null;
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
          {outcome ? (
            <p
              className={`s500-install-msg ${outcome.kind === 'installed' ? 'is-ok' : 'is-error'}`}
              role={outcome.kind === 'installed' ? 'status' : 'alert'}
            >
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
                  <button type="button" className="s500-install-copy" onClick={() => copy(cmd)}>
                    {copied === cmd ? '已复制' : '复制'}
                  </button>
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


/** 点击卡片时，若落点在这些交互元素（安装按钮、安装确认区、链接等）内，则不打开详情弹窗。 */
const CARD_INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, label, [role="button"], .s500-install-panel';

const INSTALL_SOURCE_LABEL: Record<string, string> = {
  npm: 'npm 预构建包',
  release: 'GitHub Release 预构建包',
  github: 'GitHub 源码',
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function PluginDetailModal({
  plugin,
  returnFocusTo,
  onClose,
}: {
  plugin: CuratedPlugin;
  returnFocusTo: HTMLElement | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const info = installInfoFor(plugin.id);
  const titleId = 's500-modal-title';

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      if (returnFocusTo && returnFocusTo.isConnected) returnFocusTo.focus();
    };
    // 仅在弹窗挂载/卸载时处理焦点与键盘监听。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(cmd);
    } catch {
      setCopied(null);
    }
  };

  const repoSafe = Boolean(plugin.repoUrl) && isSafeHttpUrl(plugin.repoUrl);

  return (
    <div
      className="s500-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="s500-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-plugin-id={plugin.id}
      >
        <header className="s500-modal-head">
          <span className="s500-rank" title={'Star 排名第 ' + plugin.rank} aria-label={'Star 排名第 ' + plugin.rank}>
            #{plugin.rank}
          </span>
          <h3 className="s500-modal-title" id={titleId}>
            {plugin.name}
          </h3>
          <button ref={closeRef} type="button" className="s500-modal-close" aria-label="关闭详情" onClick={onClose}>
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="s500-modal-body">
          <div className="s500-modal-meta">
            <span className="s500-tag">{plugin.category}</span>
            <span className="s500-stars" aria-label={'GitHub Stars ' + plugin.stars}>
              <span aria-hidden="true">★</span> {plugin.stars.toLocaleString('en-US')}
            </span>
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
                {repoSafe ? (
                  <a className="s500-link s500-modal-repo" href={plugin.repoUrl} target="_blank" rel="noopener noreferrer">
                    {plugin.repoUrl} ↗
                  </a>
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
                    <button type="button" className="s500-install-copy" onClick={() => copy(cmd)}>
                      {copied === cmd ? '已复制' : '复制'}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="s500-install-msg">没有记录该插件的安装命令，请到「GitHub 仓库」查看安装方式。</p>
            )}
          </section>
        </div>
      </div>
    </div>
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

  const onCardClick = (e: ReactMouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest(CARD_INTERACTIVE_SELECTOR)) return;
    // 用户正在选中文本时不弹出详情。
    const selection = e.currentTarget.ownerDocument.getSelection?.();
    if (selection && !selection.isCollapsed && e.currentTarget.contains(selection.anchorNode)) return;
    onOpenDetail(plugin, e.currentTarget);
  };

  const onCardKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onOpenDetail(plugin, e.currentTarget);
  };

  return (
    <article
      className="s500-card"
      data-rank={plugin.rank}
      data-plugin-id={plugin.id}
      tabIndex={0}
      aria-haspopup="dialog"
      title="点击查看详情"
      onClick={onCardClick}
      onKeyDown={onCardKeyDown}
    >
      <header className="s500-card-head">
        <span className="s500-rank" title={`Star 排名第 ${plugin.rank}`} aria-label={`Star 排名第 ${plugin.rank}`}>
          #{plugin.rank}
        </span>
        <h3 className="s500-name" title={plugin.name}>
          {plugin.name}
        </h3>
        <button
          type="button"
          className={`s500-install${installed ? ' is-installed' : ''}`}
          aria-label={`${installed ? '已安装' : '安装'} ${plugin.name}`}
          aria-expanded={expanded}
          disabled={state.phase === 'running'}
          onClick={onInstallClick}
        >
          {installed ? '已安装' : state.phase === 'running' ? '安装中…' : '安装'}
        </button>
      </header>
      <div className="s500-meta">
        <span className="s500-tag">{plugin.category}</span>
        <span className="s500-purposes" aria-label="用途">
          {plugin.purposes.map((id) => <span key={id}>{purposeNames.get(id)}</span>)}
        </span>
      </div>
      <p className="s500-desc" title={plugin.description}>
        {plugin.description}
      </p>
      {expanded ? (
        <InstallPanel
          plugin={plugin}
          state={state}
          managerAvailable={managerAvailable}
          onConfirm={onConfirm}
          onCancel={closeInstall}
        />
      ) : null}
      <footer className="s500-card-foot">
        <span className="s500-stars" title={`GitHub Stars：${plugin.stars}`} aria-label={`GitHub Stars ${plugin.stars}`}>
          <span aria-hidden="true">★</span> {formatStars(plugin.stars)}
        </span>
        <ExternalLink href={plugin.repoUrl} label="GitHub 仓库" name={plugin.name} />
      </footer>
    </article>
  );
}

const FILTER_TABS = [['purpose', '用途'], ['category', '市场分类']] as const;
type FilterTab = (typeof FILTER_TABS)[number][0];
const VIEW_MODES = [['card', '卡片视图'], ['list', '列表视图']] as const;
type ViewMode = (typeof VIEW_MODES)[number][0];

function ViewIcon({ mode }: { mode: ViewMode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {mode === 'card' ? (
        <path d="M2 2h4.5v4.5H2zm7.5 0H14v4.5H9.5zM2 9.5h4.5V14H2zm7.5 0H14V14H9.5z" />
      ) : (
        <path d="M2.25 3.5h.5m2.5 0h8.5m-11.5 4.5h.5m2.5 0h8.5m-11.5 4.5h.5m2.5 0h8.5" />
      )}
    </svg>
  );
}

export function CuratedMarket({ plugins, purposes, source, updatedAt, canReturn, onReturn, getPluginManager }: CuratedMarketProps) {
  const [category, setCategory] = useState<string>(ALL_CATEGORY);
  const [purpose, setPurpose] = useState('');
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('purpose');
  const [mode, setMode] = useState<ViewMode>('card');
  const [dismissViewTip, setDismissViewTip] = useState(false);
  const [detail, setDetail] = useState<CuratedPlugin | null>(null);
  const [installs, setInstalls] = useState<ReadonlyMap<string, InstallState>>(() => new Map());
  const latestInstalls = useRef(installs);
  const inFlight = useRef(new Set<string>());
  const mounted = useRef(false);
  const detailOpener = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const viewSwitch = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const resultCount = useRef<HTMLSpanElement>(null);
  const filterId = useId();

  const categories = useMemo(() => categoryCounts(plugins), [plugins]);
  const purposeNames = useMemo(() => new Map(purposes.map(({ id, label }) => [id, label])), [purposes]);
  const visible = useMemo(() => filterPlugins(plugins, { category, purpose, query }), [plugins, category, purpose, query]);
  const capture = useMarketLayout(mode, visible, filterTab, root, grid, toolbar);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const controls = viewSwitch.current;
    if (!controls) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && controls.querySelector('button:is(:hover, :focus-visible)')) setDismissViewTip(true);
    };
    controls.ownerDocument.addEventListener('keydown', dismiss);
    return () => controls.ownerDocument.removeEventListener('keydown', dismiss);
  }, []);

  const manager = () => {
    try {
      return getPluginManager?.();
    } catch {
      return undefined;
    }
  };
  const managerAvailable = Boolean(manager()); // Look up the local Remote facade, not its install state.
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
      <div className="s500-header">
        <div className="s500-title-block">
          <h2 className="s500-title">精选插件</h2>
          <p className="s500-subtitle">
            GitHub Stars &gt; 500 的 DeepSeek Harness 插件，共 {plugins.length} 个，按 Star 排名排列。数据来源：{source}
            {updatedAt ? `，更新时间：${updatedAt}` : ''}
          </p>
        </div>
        {canReturn ? (
          <button type="button" className="s500-back" onClick={onReturn}>
            返回对话
          </button>
        ) : null}
      </div>

      <div className="s500-toolbar" ref={toolbar}>
        <input
          type="search"
          ref={search}
          className="s500-search"
          placeholder="搜索插件，按名称或描述…"
          aria-label="搜索插件，按名称或描述"
          value={query}
          onChange={(e) => {
            capture();
            setQuery(e.currentTarget.value);
          }}
        />
        <div className="s500-view-switch" ref={viewSwitch} role="group" aria-label="显示方式" data-tip-dismissed={dismissViewTip || undefined}>
          {VIEW_MODES.map(([viewMode, label]) => (
            <button key={viewMode} type="button" aria-label={label} data-tooltip={label}
              aria-pressed={mode === viewMode} onClick={() => selectMode(viewMode)}
              onMouseEnter={() => setDismissViewTip(false)} onFocus={() => setDismissViewTip(false)}>
              <ViewIcon mode={viewMode} />
            </button>
          ))}
        </div>
      </div>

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
        <div className="s500-empty">
          <p>没有匹配的插件</p>
          <button type="button" className="s500-clear-filter" onClick={(event) => {
            if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
              search.current?.focus({ preventScroll: true });
            }
            capture();
            setQuery('');
            setPurpose('');
            setCategory(ALL_CATEGORY);
          }}>清除搜索与筛选</button>
        </div>
      ) : null}

      {detail ? (
        <PluginDetailModal plugin={detail} returnFocusTo={detailOpener.current} onClose={() => setDetail(null)} />
      ) : null}
    </div>
  );
}
