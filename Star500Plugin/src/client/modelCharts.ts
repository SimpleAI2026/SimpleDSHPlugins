import * as echarts from 'echarts/core';
import { BarChart, LineChart, ScatterChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';
import {
  escapeHtml,
  formatBoardValue,
  formatContextWindow,
  formatSourceRawValue,
  formatUsd,
  formatUsdPerM,
  truncateLabel,
  type CompositeBoard,
  type CompositeModelEntry,
  type ParetoDataset,
  type SourceBreakdownDataset,
  type SourceId,
} from './modelLeaderboardsData.ts';

echarts.use([
  BarChart,
  ScatterChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  AriaComponent,
  SVGRenderer,
]);

export { echarts };

export interface ChartTheme {
  dark: boolean;
  aaPrimary: string;
  aaPrimaryDeep: string;
  aaOpenWeights: string;
  aaSeries3: string;
  aaSeries4: string;
  aaSeries5: string;
  aaGrid: string;
  text: string;
  textMuted: string;
  border: string;
  surface: string;
  surface2: string;
}

// 2026-12-27 实测 Artificial Analysis 官网 CSS 色板（融合 Star500 深浅色对比度要求）
const LIGHT_THEME: ChartTheme = {
  dark: false,
  aaPrimary: '#8842fd',
  aaPrimaryDeep: '#6c1bfd',
  aaOpenWeights: '#0089f4',
  aaSeries3: '#004c43',
  aaSeries4: '#ff7734',
  aaSeries5: '#cc785c',
  aaGrid: '#e7e7e7',
  text: '#1f2328',
  textMuted: '#57606a',
  border: 'rgba(31, 35, 40, 0.14)',
  surface: '#ffffff',
  surface2: '#f4f5f7',
};

const DARK_THEME: ChartTheme = {
  dark: true,
  aaPrimary: '#c394ff',
  aaPrimaryDeep: '#8842fd',
  aaOpenWeights: '#4fb5ff',
  aaSeries3: '#0fd9d2',
  aaSeries4: '#ff8f57',
  aaSeries5: '#e676fd',
  aaGrid: 'rgba(255, 255, 255, 0.1)',
  text: '#e6edf3',
  textMuted: '#9aa4b2',
  border: 'rgba(255, 255, 255, 0.16)',
  surface: '#161b22',
  surface2: '#21262d',
};

function cssVar(style: CSSStyleDeclaration | null, name: string, fallback: string): string {
  const val = style?.getPropertyValue(name)?.trim();
  return val || fallback;
}

export function readChartTheme(element: HTMLElement | null): ChartTheme {
  const dark = Boolean(
    element?.closest?.('[data-theme="dark"], .dark') ||
      (typeof document !== 'undefined' &&
        (document.documentElement.dataset.theme === 'dark' ||
          document.documentElement.classList.contains('dark') ||
          document.body?.classList.contains('dark'))),
  );
  const base = dark ? DARK_THEME : LIGHT_THEME;
  if (!element || typeof getComputedStyle !== 'function') return base;
  try {
    const style = getComputedStyle(element);
    return {
      ...base,
      aaPrimary: cssVar(style, '--s500-aa-primary', base.aaPrimary),
      aaPrimaryDeep: cssVar(style, '--s500-aa-primary-deep', base.aaPrimaryDeep),
      aaOpenWeights: cssVar(style, '--s500-aa-open-weights', base.aaOpenWeights),
      aaSeries3: cssVar(style, '--s500-aa-series-3', base.aaSeries3),
      aaSeries4: cssVar(style, '--s500-aa-series-4', base.aaSeries4),
      aaSeries5: cssVar(style, '--s500-aa-series-5', base.aaSeries5),
      aaGrid: cssVar(style, '--s500-aa-grid', base.aaGrid),
      text: cssVar(style, '--s500-text', base.text),
      textMuted: cssVar(style, '--s500-text-2', base.textMuted),
      border: cssVar(style, '--s500-border', base.border),
      surface: cssVar(style, '--s500-surface', base.surface),
      surface2: cssVar(style, '--s500-surface-2', base.surface2),
    };
  } catch {
    return base;
  }
}

function baseTooltip(theme: ChartTheme) {
  return {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    textStyle: { color: theme.text, fontSize: 12 },
    confine: true,
  };
}

export function sourceColor(id: SourceId, theme: ChartTheme): string {
  switch (id) {
    case 'aa':
    case 'aa_time': return theme.aaPrimary;
    case 'aa_ttft': return theme.aaSeries5;
    case 'lmarena': return theme.aaOpenWeights;
    case 'github': return theme.aaSeries3;
    case 'openrouter': return theme.aaSeries4;
  }
}

export function buildCompositeRankingBarOption({
  board,
  entries,
  limit,
  theme,
  reducedMotion,
  narrow,
}: {
  board: CompositeBoard;
  entries: CompositeModelEntry[];
  limit: number;
  theme: ChartTheme;
  reducedMotion: boolean;
  narrow: boolean;
}): EChartsCoreOption {
  const plottable = entries.filter((e) => {
    if (board.id === 'cost') return board.unit === 'USD/M' ? e.blendedUsdPerM != null : e.costPerTaskUsd != null;
    if (board.id === 'speed') return e.timePerTaskMin != null;
    if (board.id === 'context') return e.contextWindow != null && e.contextWindow > 0;
    return e.compositeScore != null;
  });
  const top = plottable.slice(0, limit).reverse();
  const labels = top.map((e) => `#${e.rank} ${truncateLabel(e.model, narrow ? 18 : 28)}`);

  const numericValue = (e: CompositeModelEntry) => {
    if (board.id === 'cost') return board.unit === 'USD/M' ? (e.blendedUsdPerM ?? 0) : (e.costPerTaskUsd ?? 0);
    if (board.id === 'speed') return e.timePerTaskMin ?? 0;
    if (board.id === 'context') return Math.round((e.contextWindow ?? 0) / 1000);
    return e.compositeScore ?? 0;
  };

  return {
    animation: !reducedMotion,
    aria: { enabled: true },
    grid: {
      left: narrow ? 132 : 210,
      right: narrow ? 56 : 74,
      top: 14,
      bottom: 34,
    },
    tooltip: {
      ...baseTooltip(theme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const first = list[0] as { dataIndex?: number } | undefined;
        const entry = first?.dataIndex != null ? top[first.dataIndex] : undefined;
        if (!entry) return '';
        const srcLines = (Object.entries(entry.sourcesDetail) as [SourceId, CompositeModelEntry['sourcesDetail'][SourceId]][])
          .filter(([, s]) => Boolean(s))
          .map(([srcId, s]) => {
            const normStr = s!.normalizedScore != null ? ` → ${s!.normalizedScore.toFixed(1)}分` : '';
            const rawStr = formatSourceRawValue(board.id, srcId, s!.rawValue);
            return `<div style="display:flex;justify-content:space-between;gap:12px;"><span>${escapeHtml(s!.sourceName)}</span><span>${escapeHtml(rawStr)}${normStr} (${Math.round(s!.effectiveWeight * 100)}%)</span></div>`;
          })
          .join('');
        const extraMetricLine =
          board.id === 'cost'
            ? `<div style="color:${theme.textMuted};margin-bottom:6px;">综合成本分：${entry.compositeScore != null ? entry.compositeScore.toFixed(1) : '—'} · OpenRouter 单价：${escapeHtml(formatUsdPerM(entry.blendedUsdPerM))}</div>`
            : board.id === 'speed'
              ? `<div style="color:${theme.textMuted};margin-bottom:6px;">综合速度分：${entry.compositeScore != null ? entry.compositeScore.toFixed(1) : '—'} · 首字延迟 TTFT：${entry.ttftSec != null ? entry.ttftSec.toFixed(2) + ' s' : '—'}</div>`
              : '';
        const sortHint = board.id === 'cost' || board.id === 'speed' ? '（排序依据，越低越好）' : '';
        return [
          `<div style="font-weight:650;margin-bottom:4px;">#${entry.rank} ${escapeHtml(entry.model)}</div>`,
          `<div style="color:${theme.textMuted};margin-bottom:6px;">${escapeHtml(entry.vendor)} · ${entry.openWeights ? '开放权重' : '闭源'} · ${entry.coverageCount}/${entry.totalBoardSources} 源</div>`,
          `<div style="margin-bottom:4px;"><strong>${escapeHtml(board.metricLabel)}：${escapeHtml(formatBoardValue(board, entry))}</strong>${sortHint}</div>`,
          extraMetricLine,
          srcLines,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      name: board.id === 'context' ? 'K tokens' : board.unit,
      nameTextStyle: { color: theme.textMuted, fontSize: 11 },
      axisLabel: { color: theme.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: theme.aaGrid, type: 'dashed' } },
      max: board.capabilityBoard ? 100 : undefined,
    },
    yAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
      axisLabel: { color: theme.text, fontSize: narrow ? 11 : 12 },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 20,
        data: top.map((e) => ({
          value: numericValue(e),
          canonicalId: e.canonicalId,
          itemStyle: {
            color: e.openWeights ? theme.aaOpenWeights : theme.aaPrimary,
            borderRadius: [0, 4, 4, 0],
          },
        })),
        label: {
          show: true,
          position: 'right',
          color: theme.text,
          fontSize: 11,
          fontWeight: 600,
          formatter: (p: { dataIndex?: number }) => {
            const e = p.dataIndex != null ? top[p.dataIndex] : undefined;
            return e ? formatBoardValue(board, e) : '';
          },
        },
      },
    ],
  };
}

export function buildParetoScatterOption({
  dataset,
  theme,
  reducedMotion,
  narrow,
}: {
  dataset: ParetoDataset;
  theme: ChartTheme;
  reducedMotion: boolean;
  narrow: boolean;
}): EChartsCoreOption {
  const proprietary = dataset.points.filter((p) => !p.entry.openWeights);
  const openWeights = dataset.points.filter((p) => p.entry.openWeights);

  const toPoint = (p: (typeof dataset.points)[number]) => ({
    value: [p.cost, p.score],
    name: p.entry.model,
    canonicalId: p.entry.canonicalId,
    entry: p.entry,
    symbolSize: p.onFrontier ? (narrow ? 11 : 13) : (narrow ? 8 : 9),
  });

  return {
    animation: !reducedMotion,
    aria: { enabled: true },
    legend: {
      top: 0,
      textStyle: { color: theme.textMuted, fontSize: 11 },
      itemWidth: 10,
      itemHeight: 10,
    },
    grid: {
      left: narrow ? 44 : 52,
      right: 18,
      top: 32,
      bottom: 42,
    },
    tooltip: {
      ...baseTooltip(theme),
      trigger: 'item',
      formatter: (params: unknown) => {
        const d = (params as { data?: { entry?: CompositeModelEntry } })?.data;
        const e = d?.entry;
        if (!e) return '';
        return [
          `<div style="font-weight:650;margin-bottom:4px;">${escapeHtml(e.model)}</div>`,
          `<div style="color:${theme.textMuted};margin-bottom:4px;">${escapeHtml(e.vendor)} · ${e.openWeights ? '开放权重' : '闭源'} · ${e.coverageCount}/${e.totalBoardSources} 源</div>`,
          `<div>综合智能分：<strong>${e.compositeScore?.toFixed(1) ?? '—'}</strong></div>`,
          `<div>单任务成本：<strong>${formatUsd(e.costPerTaskUsd)}</strong></div>`,
          `<div>上下文窗口：${formatContextWindow(e.contextWindow)}</div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'log',
      name: '单任务成本 USD（越低越好）',
      nameLocation: 'middle',
      nameGap: 26,
      nameTextStyle: { color: theme.textMuted, fontSize: 11 },
      axisLabel: {
        color: theme.textMuted,
        fontSize: 11,
        formatter: (v: number) => `$${v}`,
      },
      splitLine: { lineStyle: { color: theme.aaGrid, type: 'dashed' } },
    },
    yAxis: {
      type: 'value',
      name: '综合分',
      nameTextStyle: { color: theme.textMuted, fontSize: 11 },
      axisLabel: { color: theme.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: theme.aaGrid, type: 'dashed' } },
      min: (val: { min: number }) => Math.max(0, Math.floor(val.min - 5)),
      max: 100,
    },
    series: [
      {
        name: '闭源模型',
        type: 'scatter',
        itemStyle: { color: theme.aaPrimary, opacity: 0.88 },
        data: proprietary.map(toPoint),
      },
      {
        name: '开放权重',
        type: 'scatter',
        itemStyle: { color: theme.aaOpenWeights, opacity: 0.9 },
        data: openWeights.map(toPoint),
      },
      {
        name: '帕累托前沿',
        type: 'line',
        showSymbol: false,
        smooth: false,
        silent: true,
        lineStyle: { color: theme.aaPrimaryDeep, width: 1.5, type: 'dashed' },
        data: dataset.frontier,
      },
    ],
  };
}

export function buildSourceBreakdownOption({
  dataset,
  theme,
  reducedMotion,
  narrow,
}: {
  dataset: SourceBreakdownDataset;
  theme: ChartTheme;
  reducedMotion: boolean;
  narrow: boolean;
}): EChartsCoreOption {
  const modelsRev = [...dataset.models].reverse().map((m) => truncateLabel(m, narrow ? 16 : 22));
  return {
    animation: !reducedMotion,
    aria: { enabled: true },
    legend: {
      top: 0,
      textStyle: { color: theme.textMuted, fontSize: 11 },
      itemWidth: 10,
      itemHeight: 10,
    },
    grid: {
      left: narrow ? 116 : 165,
      right: 18,
      top: 32,
      bottom: 30,
    },
    tooltip: {
      ...baseTooltip(theme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    },
    xAxis: {
      type: 'value',
      max: 100,
      axisLabel: { color: theme.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: theme.aaGrid, type: 'dashed' } },
    },
    yAxis: {
      type: 'category',
      data: modelsRev,
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
      axisLabel: { color: theme.text, fontSize: 11 },
    },
    series: dataset.series.map((s) => ({
      name: s.name,
      type: 'bar',
      barGap: '12%',
      barMaxWidth: 8,
      itemStyle: { color: sourceColor(s.id, theme), borderRadius: [0, 3, 3, 0] },
      data: [...s.values].reverse(),
    })),
  };
}
