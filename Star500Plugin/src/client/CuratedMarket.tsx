import { useMemo, useState } from 'react';
import {
  ALL_CATEGORY,
  categoryCounts,
  filterPlugins,
  formatStars,
  isSafeHttpUrl,
  type CuratedPlugin,
} from './filter.ts';
import { installInfoFor, runInstall, type InstallOutcome, type PluginManagerRemote } from './install.ts';

export interface CuratedMarketProps {
  plugins: readonly CuratedPlugin[];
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
  | { phase: 'done'; outcome: InstallOutcome };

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

function PluginCard({
  plugin,
  getPluginManager,
}: {
  plugin: CuratedPlugin;
  getPluginManager?: () => PluginManagerRemote | undefined;
}) {
  const [state, setState] = useState<InstallState>({ phase: 'idle' });
  const manager = () => {
    try {
      return getPluginManager?.();
    } catch {
      return undefined;
    }
  };
  const managerAvailable = Boolean(manager());
  const info = installInfoFor(plugin.id);

  const onInstallClick = () => {
    if (state.phase === 'running') return;
    setState(state.phase === 'idle' ? { phase: 'confirm' } : { phase: 'idle' });
  };

  const onConfirm = async () => {
    if (!info) return;
    setState({ phase: 'running' });
    const outcome = await runInstall(manager(), info.installSpec);
    setState({ phase: 'done', outcome });
  };

  const installed = state.phase === 'done' && state.outcome.kind === 'installed';

  return (
    <article className="s500-card" data-rank={plugin.rank} data-plugin-id={plugin.id}>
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
          aria-expanded={state.phase !== 'idle'}
          disabled={state.phase === 'running'}
          onClick={onInstallClick}
        >
          {installed ? '已安装' : state.phase === 'running' ? '安装中…' : '安装'}
        </button>
      </header>
      <div className="s500-meta">
        <span className="s500-tag">{plugin.category}</span>
      </div>
      <p className="s500-desc" title={plugin.description}>
        {plugin.description}
      </p>
      {state.phase !== 'idle' ? (
        <InstallPanel
          plugin={plugin}
          state={state}
          managerAvailable={managerAvailable}
          onConfirm={onConfirm}
          onCancel={() => setState({ phase: 'idle' })}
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

export function CuratedMarket({ plugins, source, updatedAt, canReturn, onReturn, getPluginManager }: CuratedMarketProps) {
  const [category, setCategory] = useState<string>(ALL_CATEGORY);
  const [query, setQuery] = useState('');

  const categories = useMemo(() => categoryCounts(plugins), [plugins]);
  const visible = useMemo(() => filterPlugins(plugins, { category, query }), [plugins, category, query]);

  return (
    <div className="s500-root">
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

      <div className="s500-toolbar">
        <input
          type="search"
          className="s500-search"
          placeholder="搜索插件，按名称或描述…"
          aria-label="搜索插件，按名称或描述"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="s500-categories" role="group" aria-label="分类筛选">
        <button
          type="button"
          className={`s500-chip${category === ALL_CATEGORY ? ' is-active' : ''}`}
          aria-pressed={category === ALL_CATEGORY}
          onClick={() => setCategory(ALL_CATEGORY)}
        >
          全部（{plugins.length}）
        </button>
        {categories.map((c) => (
          <button
            key={c.category}
            type="button"
            className={`s500-chip${category === c.category ? ' is-active' : ''}`}
            aria-pressed={category === c.category}
            onClick={() => setCategory(c.category)}
          >
            {c.category}（{c.count}）
          </button>
        ))}
      </div>

      <div className="s500-count" aria-live="polite">
        当前显示 {visible.length} 个精选插件
      </div>

      {visible.length === 0 ? (
        <div className="s500-empty" role="status">
          没有匹配的插件
        </div>
      ) : (
        <div className="s500-grid">
          {visible.map((p) => (
            <PluginCard key={p.id || `${p.rank}-${p.name}`} plugin={p} getPluginManager={getPluginManager} />
          ))}
        </div>
      )}
    </div>
  );
}
