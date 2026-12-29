import { useEffect, useMemo, useRef, useState } from 'react';
import { createDiagramMermaidConfig, detectDiagramStyleOverrides, validateDiagramStyle, type DiagramStyle } from './themes.ts';
import { inlineDiagramSvg, type DiagramCssParser } from './svg.ts';
import { isDiagramAbortError, sharedDiagramQueue, type DiagramQueue, type DiagramRender, type DiagramSanitize } from './queue.ts';

export interface MermaidDiagramProps {
  source: string;
  style?: DiagramStyle;
  render: DiagramRender;
  /** 必填：插入页面前由调用方消毒 SVG。 */
  sanitize: DiagramSanitize;
  queue?: DiagramQueue;
  parseCss?: DiagramCssParser;
  className?: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'ready'; svg: string }
  | { status: 'error'; message: string };

export async function renderStyledDiagram(
  source: string,
  style: DiagramStyle,
  render: DiagramRender,
  sanitize: DiagramSanitize,
  options: { signal?: AbortSignal; queue?: DiagramQueue; parseCss?: DiagramCssParser } = {},
): Promise<string> {
  if (typeof sanitize !== 'function') throw new Error('缺少 SVG 消毒回调，无法显示图表');
  const config = createDiagramMermaidConfig(style);
  const queue = options.queue ?? sharedDiagramQueue;
  return queue.run(async () => {
    const raw = await render(source, config, options.signal);
    if (options.signal?.aborted) {
      const error = new Error('图表渲染已取消');
      error.name = 'AbortError';
      throw error;
    }
    const inlined = inlineDiagramSvg(raw, style, options.parseCss ? { parseCss: options.parseCss } : {});
    const safe = sanitize(inlined);
    if (typeof safe !== 'string' || !/<svg[\s>]/i.test(safe)) throw new Error('消毒后的结果中没有 SVG 图表');
    return safe;
  }, options.signal);
}

export function MermaidDiagram({
  source, style, render, sanitize, queue = sharedDiagramQueue, parseCss, className = '',
}: MermaidDiagramProps) {
  const styleKey = JSON.stringify(style ?? {});
  const [state, setState] = useState<{ key: object | null; view: ViewState }>({ key: null, view: { status: 'loading' } });
  const request = useMemo(() => ({}), [source, styleKey, render, sanitize, queue, parseCss]);
  const overrides = useMemo(() => detectDiagramStyleOverrides(source), [source]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const current = JSON.parse(styleKey) as DiagramStyle;
    const checked = validateDiagramStyle(current);
    if (!checked.ok) {
      setState({ key: request, view: { status: 'error', message: checked.errors.join('；') } });
      return () => { active = false; controller.abort(); };
    }
    setState({ key: request, view: { status: 'loading' } });
    renderStyledDiagram(source, current, render, sanitize, {
      signal: controller.signal, queue, ...(parseCss ? { parseCss } : {}),
    }).then(
      (svg) => { if (active) setState({ key: request, view: { status: 'ready', svg } }); },
      (error: unknown) => {
        if (!active || isDiagramAbortError(error)) return;
        setState({ key: request, view: { status: 'error', message: error instanceof Error ? error.message : String(error) } });
      },
    );
    return () => { active = false; controller.abort(); };
  }, [request, source, styleKey, render, sanitize, queue, parseCss]);

  const view: ViewState = typeof sanitize !== 'function'
    ? { status: 'error', message: '缺少 SVG 消毒回调，无法显示图表' }
    : state.key === request ? state.view : { status: 'loading' };
  // 重新渲染期间保留上一张图，避免编辑时反复闪回占位。
  const previous = useRef<string | null>(null);
  if (view.status === 'ready') previous.current = view.svg;
  const svg = view.status === 'ready' ? view.svg : view.status === 'loading' ? previous.current : null;

  return (
    <div className={'dshx-diagram' + (className ? ' ' + className : '')} aria-busy={view.status === 'loading' || undefined}>
      {overrides.length > 0 ? (
        <div className="dshx-diagram-hint" role="status">
          源码中的全局样式设置（{overrides.join('、')}）在美化模式下未生效，当前使用面板中的样式。
        </div>
      ) : null}
      {view.status === 'loading' && !svg ? <div className="dshx-diagram-hint" role="status">正在渲染图表…</div> : null}
      {svg ? <div className="dshx-diagram-canvas" dangerouslySetInnerHTML={{ __html: svg }} /> : null}
      {view.status === 'error' ? (
        <div className="dshx-diagram-failure">
          <div className="dshx-diagram-error" role="alert">图表渲染失败：{view.message}</div>
          <pre>{source}</pre>
        </div>
      ) : null}
    </div>
  );
}
