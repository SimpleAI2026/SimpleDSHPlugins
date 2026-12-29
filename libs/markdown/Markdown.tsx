import { useMemo, type ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline } from './parse.ts';

export type WikilinkNode = Extract<Inline, { type: 'wikilink' }>;

export interface MarkdownHandlers {
  renderWikilink?: (link: WikilinkNode, line: number) => ReactNode;
  /** 相对链接（非 http/mailto/锚点）。返回 null 时按纯文本显示。 */
  renderLocalLink?: (href: string, label: ReactNode) => ReactNode;
  /** 图片一律由使用方决定能否加载；缺省只显示替代文字。 */
  renderImage?: (src: string, alt: string, width?: number) => ReactNode;
  /** 返回 undefined 时按普通代码块显示。 */
  renderCode?: (language: string, text: string, index: number) => ReactNode | undefined;
  onTag?: (tag: string) => void;
  onToggleTask?: (line: number) => void;
  onAnchor?: (heading: string) => void;
}

const SAFE_EXTERNAL = /^(?:https?:|mailto:)/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function renderInline(nodes: Inline[], line: number, h: MarkdownHandlers): ReactNode[] {
  return nodes.map((node, key) => {
    switch (node.type) {
      case 'text': return node.text;
      case 'code': return <code key={key}>{node.text}</code>;
      case 'strong': return <strong key={key}>{renderInline(node.children, line, h)}</strong>;
      case 'em': return <em key={key}>{renderInline(node.children, line, h)}</em>;
      case 'del': return <del key={key}>{renderInline(node.children, line, h)}</del>;
      case 'mark': return <mark key={key}>{renderInline(node.children, line, h)}</mark>;
      case 'break': return <br key={key} />;
      case 'tag':
        return h.onTag
          ? <button key={key} type="button" className="dshx-md-tag" onClick={() => h.onTag!(node.name)}>#{node.name}</button>
          : <span key={key} className="dshx-md-tag">#{node.name}</span>;
      case 'wikilink':
        return <span key={key}>{h.renderWikilink?.(node, line) ?? node.alias ?? node.target}</span>;
      case 'image':
        return <span key={key}>{h.renderImage?.(node.src, node.alt, node.width) ?? node.alt}</span>;
      case 'link': {
        const label = renderInline(node.children, line, h);
        if (SAFE_EXTERNAL.test(node.href)) return <a key={key} href={node.href} target="_blank" rel="noopener noreferrer">{label}</a>;
        if (node.href.startsWith('#') && h.onAnchor) {
          return <button key={key} type="button" className="dshx-md-link" onClick={() => h.onAnchor!(safeDecode(node.href.slice(1)))}>{label}</button>;
        }
        const local = HAS_SCHEME.test(node.href) ? null : h.renderLocalLink?.(node.href, label);
        return <span key={key}>{local ?? label}</span>;
      }
    }
  });
}

function renderBlocks(blocks: Block[], h: MarkdownHandlers, counter: { code: number }): ReactNode[] {
  return blocks.map((block) => {
    const key = `${block.type}-${block.line}`;
    const line = block.line;
    switch (block.type) {
      case 'frontmatter':
        return block.entries.length === 0 ? null : (
          <dl key={key} className="dshx-md-props">
            {block.entries.map((entry) => (
              <div key={entry.key}>
                <dt>{entry.key}</dt>
                <dd>{entry.values.map((value, i) => <span key={i}>{value}</span>)}</dd>
              </div>
            ))}
          </dl>
        );
      case 'heading': {
        const Tag = `h${block.level}` as 'h1';
        return <Tag key={key} data-line={line}>{renderInline(block.inline, line, h)}</Tag>;
      }
      case 'paragraph':
        return <p key={key} data-line={line}>{renderInline(block.inline, line, h)}</p>;
      case 'hr':
        return <hr key={key} />;
      case 'code': {
        // 按出现顺序编号：在代码块上方编辑不会让它重新挂载。
        const index = counter.code++;
        const custom = h.renderCode?.(block.language, block.text, index);
        if (custom !== undefined) return <div key={`custom-${index}`}>{custom}</div>;
        return <pre key={key} data-language={block.language || undefined}><code>{block.text}</code></pre>;
      }
      case 'quote':
        return <blockquote key={key}>{renderBlocks(block.children, h, counter)}</blockquote>;
      case 'callout':
        return (
          <aside key={key} className="dshx-md-callout" data-kind={block.kind}>
            <strong>{block.title}</strong>
            {renderBlocks(block.children, h, counter)}
          </aside>
        );
      case 'list': {
        const items = block.items.map((item) => (
          <li key={item.line} data-line={item.line} data-task={item.checked === undefined ? undefined : item.checked ? 'done' : 'open'}>
            {item.checked !== undefined && (
              <input type="checkbox" checked={item.checked} disabled={!h.onToggleTask} aria-label="切换任务状态" onChange={() => h.onToggleTask?.(item.line)} />
            )}
            <span>{renderInline(item.inline, item.line, h)}</span>
            {renderBlocks(item.children, h, counter)}
          </li>
        ));
        return block.ordered ? <ol key={key} start={block.start}>{items}</ol> : <ul key={key}>{items}</ul>;
      }
      case 'table':
        return (
          <div key={key} className="dshx-md-table">
            <table>
              <thead><tr>{block.header.map((cell, c) => <th key={c} style={{ textAlign: block.align[c] }}>{renderInline(cell, line, h)}</th>)}</tr></thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>{row.map((cell, c) => <td key={c} style={{ textAlign: block.align[c] }}>{renderInline(cell, line + 2 + r, h)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  });
}

export function Markdown({ source, className = '', ...handlers }: MarkdownHandlers & { source: string; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  return <div className={`dshx-md ${className}`}>{renderBlocks(blocks, handlers, { code: 0 })}</div>;
}
