import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { EChartBox } from './EChartBox.tsx';
import {
  buildCompositeRankingBarOption,
  buildParetoScatterOption,
  buildSourceBreakdownOption,
  readChartTheme,
  type ChartTheme,
} from './modelCharts.ts';
import {
  buildParetoDataset,
  buildSourceBreakdownDataset,
  createInitialCompositeFilter,
  filterCompositeEntries,
  formatBoardValue,
  formatContextWindow,
  formatSourceRawValue,
  formatUsd,
  formatUsdPerM,
  listVendors,
  type CompositeBoardId,
  type CompositeFilterState,
  type CompositeModelEntry,
  type SourceId,
  type ModelLeaderboardsSnapshot,
} from './modelLeaderboardsData.ts';

export interface ModelLeaderboardsProps {
  snapshot: ModelLeaderboardsSnapshot;
  active: boolean;
  beforeHide: MutableRefObject<(() => void) | null>;
}

const EFFORT_LABELS: Record<string, string> = {
  max: 'Max',
  xhigh: 'xHigh',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  minimal: 'Minimal',
  'non-reasoning': 'Non-Reasoning',
  default: '默认',
};

export function ModelLeaderboards({ snapshot, active, beforeHide }: ModelLeaderboardsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<CompositeFilterState>(() => createInitialCompositeFilter(snapshot));
  const [selected, setSelected] = useState<CompositeModelEntry | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [theme, setTheme] = useState<ChartTheme>(() => readChartTheme(null));
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    beforeHide.current = () => {
      setSelected(null);
    };
    return () => {
      beforeHide.current = null;
    };
  }, [beforeHide]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const syncTheme = () => setTheme(readChartTheme(el));
    const syncWidth = () => {
      const w = el.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280);
      setNarrow(w < 640);
    };
    syncTheme();
    syncWidth();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncWidth);
      ro.observe(el);
    }

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      mo = new MutationObserver(syncTheme);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
      if (document.body) {
        mo.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
      }
    }

    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [active]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelected(null);
        openerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const currentBoard = useMemo(
    () => snapshot.boards.find((b) => b.id === filter.boardId) ?? snapshot.boards[0],
    [snapshot.boards, filter.boardId],
  );

  const vendors = useMemo(() => listVendors(currentBoard), [currentBoard]);
  const entries = useMemo(() => filterCompositeEntries(currentBoard, filter), [currentBoard, filter]);
  const paretoData = useMemo(() => buildParetoDataset(snapshot, entries), [snapshot, entries]);
  const breakdownData = useMemo(
    () => (currentBoard ? buildSourceBreakdownDataset(currentBoard, entries, narrow ? 8 : 10) : null),
    [currentBoard, entries, narrow],
  );

  const rankingOption = useMemo(() => {
    if (!currentBoard || entries.length === 0) return null;
    return buildCompositeRankingBarOption({
      board: currentBoard,
      entries,
      limit: filter.limit,
      theme,
      reducedMotion,
      narrow,
    });
  }, [currentBoard, entries, filter.limit, theme, reducedMotion, narrow]);

  const paretoOption = useMemo(() => {
    if (paretoData.points.length === 0) return null;
    return buildParetoScatterOption({
      dataset: paretoData,
      theme,
      reducedMotion,
      narrow,
    });
  }, [paretoData, theme, reducedMotion, narrow]);

  const breakdownOption = useMemo(() => {
    if (!breakdownData || breakdownData.series.length === 0 || breakdownData.models.length === 0) return null;
    return buildSourceBreakdownOption({
      dataset: breakdownData,
      theme,
      reducedMotion,
      narrow,
    });
  }, [breakdownData, theme, reducedMotion, narrow]);

  const openDetail = (entry: CompositeModelEntry, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setSelected(entry);
  };

  const resetFilters = () => {
    setFilter((prev) => ({
      ...createInitialCompositeFilter(snapshot),
      boardId: prev.boardId,
    }));
  };

  const toggleSort = (col: CompositeFilterState['sortBy']) => {
    setFilter((prev) => {
      if (prev.sortBy === col) {
        return { ...prev, sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDir = col === 'rank' || col === 'cost' || col === 'speed' ? 'asc' : 'desc';
      return { ...prev, sortBy: col, sortDir: defaultDir };
    });
  };

  const switchBoard = (boardId: CompositeBoardId) => {
    setFilter((prev) => ({
      ...prev,
      boardId,
      vendor: 'all',
      sortBy: 'rank',
      sortDir: 'asc',
    }));
  };

  const weightSummary = currentBoard
    ? Object.entries(currentBoard.weights)
        .map(([k, w]) => {
          const fallbackNames: Record<string, string> = { aa_time: 'Artificial Analysis（任务耗时）', aa_ttft: 'Artificial Analysis（首字延迟 TTFT）' };
          const name = snapshot.sources.find((s) => s.id === k)?.name ?? fallbackNames[k] ?? k;
          return `${name} ${Math.round((w ?? 0) * 100)}%`;
        })
        .join(' · ')
    : '';

  const barCount = Math.min(filter.limit, entries.length);
  const rankingHeight = Math.max(280, barCount * 30 + 54);

  return (
    <div ref={rootRef} className="s500-root s500-models-root s500-ml-root" data-distribution-mode={snapshot.distributionMode}>
      {/* 顶部概览与许可声明 */}
      <div className="s500-card s500-ml-banner">
        <div className="s500-ml-banner-head">
          <div>
            <h3 className="s500-ml-banner-title">四源加权综合模型榜</h3>
            <p className="s500-ml-banner-sub">
              融合 Artificial Analysis、LMArena、OpenRouter、GitHub 快照四家最新数据 · 快照日期 {snapshot.snapshotDate}
            </p>
          </div>
          <div className="s500-ml-source-pills" aria-label="融合来源状态">
            {snapshot.sources.map((src) => (
              <span
                key={src.id}
                className={`s500-ml-source-pill ${src.status === 'ok' ? 'is-ok' : 'is-muted'}`}
                title={`${src.name}（更新：${src.updatedAt}，许可：${src.license}）`}
              >
                <span className={`s500-ml-dot s500-ml-dot-${src.id}`} aria-hidden="true" />
                {src.name} ({src.count})
              </span>
            ))}
          </div>
        </div>
        <div className="s500-ml-notice-bar" role="note">
          <span className="s500-ml-mode-badge">
            {snapshot.distributionMode === 'local-personal-only' ? '本机个人版' : '公开合规版'}
          </span>
          <span>{snapshot.artificialAnalysisNotice}</span>
        </div>
      </div>

      {/* 6 个仿 Artificial Analysis 综合分栏 */}
      <div className="s500-ml-board-tabs" role="tablist" aria-label="综合模型榜分栏">
        {snapshot.boards.map((board) => {
          const isActive = currentBoard?.id === board.id;
          return (
            <button
              key={board.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`s500-ml-board-tab ${isActive ? 'is-active' : ''}`}
              onClick={() => switchBoard(board.id)}
            >
              <span className="s500-ml-board-tab-title">{board.title}</span>
              <span className="s500-ml-board-tab-sub">{board.subtitle}</span>
            </button>
          );
        })}
      </div>

      {/* 紧凑属性筛选条 */}
      <div className="s500-card s500-ml-toolbar">
        <div className="s500-ml-filter-row">
          <div className="s500-ml-seg" role="group" aria-label="开闭源筛选">
            {(
              [
                ['all', '全部模型'],
                ['proprietary', '闭源'],
                ['open', '开放权重'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`s500-ml-seg-btn ${filter.openWeightsFilter === val ? 'is-active' : ''}`}
                aria-pressed={filter.openWeightsFilter === val}
                onClick={() => setFilter((prev) => ({ ...prev, openWeightsFilter: val }))}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="s500-ml-field">
            <span className="s500-ml-field-label">厂商</span>
            <span className="s500-select-control s500-select-control-vendor">
              <select
                className="s500-model-select"
                aria-label="按厂商筛选"
                value={filter.vendor}
                onChange={(e) => setFilter((prev) => ({ ...prev, vendor: e.target.value }))}
              >
                <option value="all">全部厂商 ({vendors.length})</option>
                {vendors.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <svg className="s500-select-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
                <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </label>

          <label className="s500-ml-field">
            <span className="s500-ml-field-label">展示数量</span>
            <span className="s500-select-control s500-select-control-limit">
              <select
                className="s500-model-select"
                aria-label="主图展示数量"
                value={filter.limit}
                onChange={(e) => setFilter((prev) => ({ ...prev, limit: Number(e.target.value) }))}
              >
                {[10, 15, 20, 30].map((n) => (
                  <option key={n} value={n}>
                    Top {n}
                  </option>
                ))}
              </select>
              <svg className="s500-select-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
                <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </label>

          <input
            type="search"
            className="s500-ml-search"
            placeholder="搜索模型名或厂商…"
            aria-label="搜索模型"
            value={filter.query}
            onChange={(e) => setFilter((prev) => ({ ...prev, query: e.target.value }))}
          />
        </div>

        <div className="s500-ml-filter-row s500-ml-filter-row-meta">
          <label className="s500-ml-check">
            <input
              type="checkbox"
              checked={filter.onlyNew}
              onChange={(e) => setFilter((prev) => ({ ...prev, onlyNew: e.target.checked }))}
            />
            <span>仅看近 90 天新模型</span>
          </label>

          {currentBoard?.capabilityBoard && currentBoard.lowCoverageCount > 0 && (
            <label className="s500-ml-check">
              <input
                type="checkbox"
                checked={filter.includeLowCoverage}
                onChange={(e) => setFilter((prev) => ({ ...prev, includeLowCoverage: e.target.checked }))}
              />
              <span>{currentBoard.id === 'cost' ? `显示仅含 OpenRouter 单价模型 (+${currentBoard.lowCoverageCount})` : `显示低覆盖单源模型 (+${currentBoard.lowCoverageCount})`}</span>
            </label>
          )}

          <span className="s500-ml-weight-hint">
            当前权重：{currentBoard?.id === 'context' ? '客观规格交叉核验' : weightSummary}
          </span>
        </div>
      </div>

      {!currentBoard || entries.length === 0 ? (
        <div className="s500-card s500-model-notice">
          <p className="s500-model-notice-title">没有符合条件的模型或榜单</p>
          <p className="s500-ml-muted">请放宽厂商、开闭源、新模型或搜索条件。</p>
          <div className="s500-model-notice-actions">
            <button type="button" className="s500-btn-primary" onClick={resetFilters}>
              清除筛选
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 主图：仿 AA 水平综合排名柱状图 */}
          <section className="s500-card s500-ml-chart-card" aria-label={`${currentBoard.title}主排名图`}>
            <div className="s500-ml-chart-head">
              <div>
                <h4 className="s500-ml-chart-title">
                  {currentBoard.title}（{currentBoard.subtitle}）
                  <span className="s500-ml-dir-tag">{currentBoard.direction}</span>
                </h4>
                <p className="s500-ml-chart-desc">{currentBoard.description}</p>
              </div>
              <div className="s500-ml-legend-inline">
                <span className="s500-ml-legend-item">
                  <span className="s500-ml-swatch s500-ml-swatch-prop" /> 闭源
                </span>
                <span className="s500-ml-legend-item">
                  <span className="s500-ml-swatch s500-ml-swatch-open" /> 开放权重
                </span>
              </div>
            </div>
            {rankingOption && (
              <EChartBox
                option={rankingOption}
                height={rankingHeight}
                active={active}
                label={`${currentBoard.title} Top ${barCount} 排名柱状图`}
                onItemClick={(params, opener) => {
                  const dataObj = params.data as { canonicalId?: string } | undefined;
                  const found = entries.find((e) => e.canonicalId === dataObj?.canonicalId);
                  if (found) openDetail(found, opener);
                }}
              />
            )}
          </section>

          {/* 辅助图表双列：帕累托散点图 + 四源归一化拆解 */}
          <div className="s500-model-charts-grid">
            <section className="s500-card s500-ml-chart-card" aria-label="综合智能与成本帕累托散点图">
              <div className="s500-ml-chart-head">
                <div>
                  <h4 className="s500-ml-chart-title">综合智能 vs 单任务成本（帕累托前沿）</h4>
                  <p className="s500-ml-chart-desc">
                    越靠左上性价比越高 · 已绘制 {paretoData.points.length} 个模型
                    {paretoData.excludedCount > 0 ? `（已自动排除 ${paretoData.excludedCount} 个缺测成本或智能分模型）` : ''}
                  </p>
                </div>
              </div>
              {paretoOption ? (
                <EChartBox
                  option={paretoOption}
                  height={320}
                  active={active}
                  label="综合智能与单任务成本帕累托散点图"
                  onItemClick={(params, opener) => {
                    const dataObj = params.data as { canonicalId?: string } | undefined;
                    const found = entries.find((e) => e.canonicalId === dataObj?.canonicalId);
                    if (found) openDetail(found, opener);
                  }}
                />
              ) : (
                <div className="s500-chart-fallback">当前筛选下暂无同时具备智能分与成本数据的模型</div>
              )}
            </section>

            <section className="s500-card s500-ml-chart-card" aria-label="四源归一化分拆解图">
              <div className="s500-ml-chart-head">
                <div>
                  <h4 className="s500-ml-chart-title">四源归一化贡献拆解（Top {breakdownData?.models.length ?? 0}）</h4>
                  <p className="s500-ml-chart-desc">
                    展示各来源 0–100 归一化得分，缺测来源留空不伪造为 0 分
                  </p>
                </div>
              </div>
              {breakdownOption ? (
                <EChartBox
                  option={breakdownOption}
                  height={320}
                  active={active}
                  label="四源归一化贡献拆解图"
                />
              ) : (
                <div className="s500-chart-fallback">当前分栏为客观规格对比，不做来源归一化拆解</div>
              )}
            </section>
          </div>

          {/* 仿 AA 总表风格的综合明细表 */}
          <section className="s500-card s500-ml-table-card" aria-label="综合模型排行明细表">
            <div className="s500-ml-chart-head">
              <div>
                <h4 className="s500-ml-chart-title">综合明细表（共 {entries.length} 个模型）</h4>
                <p className="s500-ml-chart-desc">{currentBoard.id === 'cost' ? '默认按单任务成本升序排列（越低越好），缺失单任务成本不进入主榜；OpenRouter 单价单独列示，不与单任务成本混排' : currentBoard.id === 'speed' ? '默认按任务耗时升序排列（越低越好）；综合速度分仅由 Artificial Analysis 任务耗时与首字延迟 TTFT 加权（OpenRouter 暂无延迟指标）' : '点击表头可排序；点击任意模型查看四家来源原始指标、归一化分与重归一权重'}</p>
              </div>
            </div>
            <div className="s500-model-table-wrap">
              <table className="s500-model-table">
                <thead>
                  <tr>
                    <th>
                      <button type="button" className="s500-ml-sort-btn" onClick={() => toggleSort('rank')}>
                        排名 {filter.sortBy === 'rank' ? (filter.sortDir === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th>模型</th>
                    <th>厂商</th>
                    <th>类型</th>
                    <th>
                      <button type="button" className="s500-ml-sort-btn" onClick={() => toggleSort('compositeScore')}>
                        {currentBoard.id === 'context' ? '上下文窗口' : currentBoard.id === 'cost' ? '综合成本分' : currentBoard.id === 'speed' ? '综合速度分' : '综合分'}{' '}
                        {filter.sortBy === 'compositeScore' ? (filter.sortDir === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th>来源覆盖</th>
                    <th>
                      <button type="button" className="s500-ml-sort-btn" onClick={() => toggleSort('cost')}>
                        单任务成本 {filter.sortBy === 'cost' ? (filter.sortDir === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    {currentBoard.id === 'cost' && <th>OpenRouter 单价</th>}
                    <th>
                      <button type="button" className="s500-ml-sort-btn" onClick={() => toggleSort('speed')}>
                        任务耗时 {filter.sortBy === 'speed' ? (filter.sortDir === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th>
                      <button type="button" className="s500-ml-sort-btn" onClick={() => toggleSort('context')}>
                        上下文 {filter.sortBy === 'context' ? (filter.sortDir === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th>发布日期</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.slice(0, 60).map((entry) => (
                    <tr key={entry.canonicalId} className={entry.lowCoverage ? 'is-low-cov' : ''}>
                      <td className="s500-td-num">#{entry.rank}</td>
                      <td>
                        <button
                          type="button"
                          className="s500-model-name-btn"
                          onClick={(e) => openDetail(entry, e.currentTarget)}
                        >
                          {entry.model}
                        </button>
                        {entry.isNew && <span className="s500-ml-badge-new">新</span>}
                        {entry.lowCoverage && <span className="s500-ml-badge-low">单源</span>}
                      </td>
                      <td>{entry.vendor}</td>
                      <td>
                        <span className={`s500-ml-type-pill ${entry.openWeights ? 'is-open' : 'is-prop'}`}>
                          {entry.openWeights ? '开放权重' : '闭源'}
                        </span>
                      </td>
                      <td className="s500-td-num s500-ml-score-cell">
                        {currentBoard.id === 'context'
                          ? formatContextWindow(entry.contextWindow)
                          : entry.compositeScore != null
                            ? entry.compositeScore.toFixed(1)
                            : '—'}
                      </td>
                      <td className="s500-td-num">
                        <span className="s500-model-note-badge">
                          {entry.coverageCount}/{entry.totalBoardSources} 源
                        </span>
                      </td>
                      <td className="s500-td-num">{formatUsd(entry.costPerTaskUsd)}</td>
                      {currentBoard.id === 'cost' && (
                        <td className="s500-td-num">{formatUsdPerM(entry.blendedUsdPerM)}</td>
                      )}
                      <td className="s500-td-num">
                        {entry.timePerTaskMin != null ? `${entry.timePerTaskMin.toFixed(1)} min` : '—'}
                      </td>
                      <td className="s500-td-num">{formatContextWindow(entry.contextWindow)}</td>
                      <td className="s500-td-num">{entry.releaseDate ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* 模型四源可追溯详情弹窗 */}
      {selected && currentBoard && (
        <div
          className="s500-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${selected.model} 四源综合详情`}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelected(null);
              openerRef.current?.focus();
            }
          }}
        >
          <div className="s500-modal s500-ml-modal">
            <div className="s500-modal-head">
              <div className="s500-ml-modal-head-text">
                <h3 className="s500-modal-title">
                  #{selected.rank} {selected.model}
                </h3>
                <p className="s500-ml-muted">
                  {selected.vendor} · {selected.openWeights ? '开放权重' : '闭源'} · 推理档位：
                  {EFFORT_LABELS[selected.effortTier] ?? selected.effortTier} · 发布：{selected.releaseDate ?? '未标注'}
                </p>
              </div>
              <button
                type="button"
                className="s500-modal-close"
                aria-label="关闭详情"
                onClick={() => {
                  setSelected(null);
                  openerRef.current?.focus();
                }}
              >
                ×
              </button>
            </div>

            <div className="s500-modal-body">
              <div className="s500-ml-kpi-grid">
                <div className="s500-ml-kpi">
                  <span>{currentBoard.metricLabel}</span>
                  <strong>{formatBoardValue(currentBoard, selected)}</strong>
                </div>
                <div className="s500-ml-kpi">
                  <span>来源覆盖</span>
                  <strong>
                    {selected.coverageCount}/{selected.totalBoardSources} 源
                  </strong>
                </div>
                <div className="s500-ml-kpi">
                  <span>单任务成本 (AA)</span>
                  <strong>{formatUsd(selected.costPerTaskUsd)}</strong>
                </div>
                <div className="s500-ml-kpi">
                  <span>OpenRouter 单价</span>
                  <strong>{formatUsdPerM(selected.blendedUsdPerM)}</strong>
                </div>
                <div className="s500-ml-kpi">
                  <span>上下文窗口</span>
                  <strong>{formatContextWindow(selected.contextWindow)}</strong>
                </div>
              </div>

              <h4 className="s500-ml-detail-sub">四家来源原始指标与重归一权重</h4>
              <div className="s500-model-table-wrap">
                <table className="s500-model-table">
                  <thead>
                    <tr>
                      <th>来源</th>
                      <th>原始值</th>
                      <th>归一化分 (0–100)</th>
                      <th>基准权重</th>
                      <th>生效权重</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(selected.sourcesDetail).map(([srcId, det]) => {
                      if (!det) return null;
                      return (
                        <tr key={srcId}>
                          <td>
                            <span className={`s500-ml-dot s500-ml-dot-${srcId}`} aria-hidden="true" />{' '}
                            {det.sourceName}
                          </td>
                          <td className="s500-td-num">{formatSourceRawValue(currentBoard.id, srcId as SourceId, det.rawValue)}</td>
                          <td className="s500-td-num">
                            {det.normalizedScore != null ? det.normalizedScore.toFixed(1) : '客观规格'}
                          </td>
                          <td className="s500-td-num">{Math.round(det.baseWeight * 100)}%</td>
                          <td className="s500-td-num">{Math.round(det.effectiveWeight * 100)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
