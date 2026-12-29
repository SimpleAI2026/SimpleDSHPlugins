import createDOMPurify from 'dompurify';
import mermaid from 'mermaid';
import type { DiagramRender, DiagramSanitize } from '../../../libs/diagram/queue.ts';

let renderSeq = 0;

/** 渲染在本地完成；串行与取消由 libs/diagram 的队列负责。 */
export const renderMermaid: DiagramRender = async (source, config) => {
  // suppressErrorRendering：语法错误时不在页面上残留 Mermaid 自带的错误图。
  // gantt.useWidth：默认按整个页面宽度排版，缩进预览栏后文字过小；
  // 日期省去年份以免互相重叠（源码里写了 axisFormat 时以源码为准）。
  mermaid.initialize({ ...config, gantt: { useWidth: 560, axisFormat: '%m-%d' }, suppressErrorRendering: true });
  const { svg } = await mermaid.render(`kb-mermaid-${Date.now().toString(36)}-${++renderSeq}`, source);
  return svg;
};

/** 笔记内容不可信：只保留 SVG 图形与文字，不允许脚本、链接和外部资源。 */
export const sanitizeDiagramSvg: DiagramSanitize = (svg) =>
  createDOMPurify(window).sanitize(svg, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: ['style', 'script', 'foreignObject', 'image', 'a'],
  });
