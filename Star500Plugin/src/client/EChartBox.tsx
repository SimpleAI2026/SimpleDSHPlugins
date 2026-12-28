import { useEffect, useRef, useState } from 'react';
import type { EChartsCoreOption, EChartsType } from 'echarts/core';
import { echarts } from './modelCharts.ts';

export interface EChartBoxProps {
  option: EChartsCoreOption;
  height: number;
  active: boolean;
  label: string;
  onItemClick?: (params: Record<string, unknown>, opener: HTMLElement | null) => void;
}

export function EChartBox({ option, height, active, label, onItemClick }: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsType | null>(null);
  const clickHandlerRef = useRef(onItemClick);
  clickHandlerRef.current = onItemClick;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let instance: EChartsType | null = null;
    try {
      instance = echarts.init(el, undefined, { renderer: 'svg' });
      chartRef.current = instance;
      setFailed(false);
    } catch {
      chartRef.current = null;
      setFailed(true);
      return;
    }

    const handleClick = (params: unknown) => {
      if (params && typeof params === 'object') {
        clickHandlerRef.current?.(params as Record<string, unknown>, el);
      }
    };
    instance.on('click', handleClick);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        try {
          if (el.clientWidth > 0 && el.clientHeight > 0) {
            instance?.resize();
          }
        } catch {
          /* ignore resize errors on detached/jsdom nodes */
        }
      });
      observer.observe(el);
    }

    return () => {
      observer?.disconnect();
      try {
        instance?.off('click', handleClick);
        instance?.dispose();
      } catch {
        /* ignore dispose errors */
      }
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = chartRef.current;
    if (!instance || failed) return;
    try {
      instance.setOption(option, { notMerge: true });
    } catch {
      setFailed(true);
    }
  }, [option, failed]);

  useEffect(() => {
    if (!active || failed) return;
    const el = containerRef.current;
    const instance = chartRef.current;
    if (!el || !instance) return;
    const resize = () => {
      try {
        instance.resize();
      } catch {
        /* ignore */
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(resize);
      return () => cancelAnimationFrame(id);
    }
    resize();
  }, [active, failed, height]);

  if (failed) {
    return (
      <div className="s500-chart-fallback" role="status" aria-label={label}>
        图表暂时无法显示
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="s500-chart-canvas"
      style={{ height: `${height}px` }}
      role="img"
      aria-label={label}
    />
  );
}
