import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { completionAt, linkEdit, linkNameFor, wrapEdit, type Completion, type TextEdit } from './model.ts';

export interface NoteSuggestion {
  path: string;
  title: string;
  insert: string;
}

export interface EditorProps {
  value: string;
  onChange: (value: string) => void;
  notes?: ReadonlyArray<{ path: string; title: string }>;
  tags: readonly string[];
  /** 可选异步笔记补全查询（Host note.quickOpen），传入后替代本地全量数组过滤。 */
  queryNoteSuggestions?: (query: string) => Promise<NoteSuggestion[]>;
  /** 进入 # 标签补全时通知父级确保标签列表已加载。 */
  onTagCompletion?: () => void;
  /** 跳到某一行；nonce 变化即执行。 */
  jump?: { line: number; nonce: number } | null;
}

interface Suggestion {
  insert: string;
  label: string;
  hint?: string;
}

const MIRRORED = ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'textIndent', 'whiteSpace', 'wordBreak', 'overflowWrap', 'tabSize'] as const;

/** 用同样排版的镜像元素量出某个字符位置相对文本框内容的坐标。 */
function caretPoint(area: HTMLTextAreaElement, position: number): { top: number; left: number; height: number } {
  const mirror = document.createElement('div');
  const style = getComputedStyle(area);
  for (const key of MIRRORED) mirror.style[key] = style[key];
  Object.assign(mirror.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '0', whiteSpace: 'pre-wrap', width: `${area.clientWidth}px` });
  mirror.textContent = area.value.slice(0, position);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const point = { top: marker.offsetTop, left: marker.offsetLeft, height: marker.offsetHeight || 20 };
  mirror.remove();
  return point;
}

function suggest(completion: Completion, notesInput: EditorProps['notes'], tags: readonly string[]): Suggestion[] {
  const notes = notesInput ?? [];
  const query = completion.query.toLowerCase();
  if (completion.type === 'tag') {
    return tags.filter((t) => t.toLowerCase().includes(query) && t.toLowerCase() !== query).slice(0, 8).map((t) => ({ insert: t, label: `#${t}` }));
  }
  const paths = notes.map((n) => n.path);
  return notes
    .filter((n) => n.title.toLowerCase().includes(query) || n.path.toLowerCase().includes(query))
    .sort((a, b) => Number(!a.title.toLowerCase().startsWith(query)) - Number(!b.title.toLowerCase().startsWith(query)) || a.title.localeCompare(b.title))
    .slice(0, 8)
    .map((n) => ({ insert: linkNameFor(n.path, paths), label: n.title, hint: n.path }));
}

export function Editor({ value, onChange, notes, tags, queryNoteSuggestions, onTagCompletion, jump }: EditorProps) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<[number, number] | null>(null);
  const [completion, setCompletion] = useState<(Completion & { top: number; left: number }) | null>(null);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<{ key: string; items: Suggestion[] } | null>(null);
  const prevTypeRef = useRef<Completion['type'] | null>(null);
  const listId = useId();
  const cType = completion?.type ?? null;
  const cQuery = completion?.query ?? '';

  useEffect(() => {
    if (cType === 'tag' && prevTypeRef.current !== 'tag') onTagCompletion?.();
    prevTypeRef.current = cType;
  }, [cType, onTagCompletion]);

  useEffect(() => {
    if (cType !== 'wikilink' || !queryNoteSuggestions || !completion) {
      setRemote(null);
      return;
    }
    let cancelled = false;
    const key = `${cType}:${cQuery}`;
    const timer = window.setTimeout(() => {
      queryNoteSuggestions(cQuery).then((list) => {
        if (cancelled) return;
        setRemote({
          key,
          items: list.slice(0, 8).map((n) => ({ insert: n.insert, label: n.title, hint: n.path })),
        });
      }).catch(() => {});
    }, 40);
    return () => { window.clearTimeout(timer); cancelled = true; };
    // completion 对象位置变动不需要重新拉取，只按类型与查询词变化拉取
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cType, cQuery, queryNoteSuggestions]);

  const remoteKey = `${cType}:${cQuery}`;
  const items = completion
    ? (completion.type === 'wikilink' && queryNoteSuggestions ? (remote && remote.key === remoteKey ? remote.items : []) : suggest(completion, notes, tags))
    : [];
  const index = Math.min(active, Math.max(0, items.length - 1));

  useLayoutEffect(() => {
    const selection = pendingSelection.current;
    if (!selection) return;
    pendingSelection.current = null;
    areaRef.current?.setSelectionRange(...selection);
  }, [value]);

  useEffect(() => {
    const area = areaRef.current;
    if (!area || !jump) return;
    const lines = area.value.split('\n');
    const position = lines.slice(0, jump.line - 1).reduce((sum, line) => sum + line.length + 1, 0);
    area.focus({ preventScroll: true });
    area.setSelectionRange(position, position);
    area.scrollTop = Math.max(0, caretPoint(area, position).top - 24);
  }, [jump]);

  const refresh = (area: HTMLTextAreaElement) => {
    const found = area.selectionStart === area.selectionEnd ? completionAt(area.value, area.selectionStart) : null;
    if (!found) {
      setCompletion(null);
      return;
    }
    const point = caretPoint(area, found.start);
    setCompletion({
      ...found,
      top: point.top - area.scrollTop + point.height + 4,
      left: Math.max(8, Math.min(point.left - area.scrollLeft, area.clientWidth - 280)),
    });
    if (found.query !== completion?.query) setActive(0);
  };

  const apply = (change: TextEdit) => {
    const area = areaRef.current!;
    area.focus();
    area.setSelectionRange(change.from, change.to);
    // execCommand 能保留撤销栈；不支持时直接改值。
    const inserted = typeof document.execCommand === 'function' && document.execCommand('insertText', false, change.insert);
    if (inserted) area.setSelectionRange(change.selectionStart, change.selectionEnd);
    else {
      pendingSelection.current = [change.selectionStart, change.selectionEnd];
      onChange(value.slice(0, change.from) + change.insert + value.slice(change.to));
    }
  };

  const accept = (suggestion: Suggestion) => {
    const area = areaRef.current!;
    if (!completion) return;
    const caret = area.selectionStart;
    const closing = completion.type !== 'wikilink' ? '' : ']]';
    const to = closing && value.startsWith(closing, caret) ? caret + closing.length : caret;
    const insert = `${suggestion.insert}${closing}`;
    const end = completion.start + insert.length;
    setCompletion(null);
    apply({ from: completion.start, to, insert, selectionStart: end, selectionEnd: end });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (completion && items.length) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        accept(items[index]!);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setCompletion(null);
        return;
      }
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const { selectionStart, selectionEnd } = event.currentTarget;
    const key = event.key.toLowerCase();
    const change = key === 'b' && !event.shiftKey ? wrapEdit(value, selectionStart, selectionEnd, '**')
      : key === 'i' && !event.shiftKey ? wrapEdit(value, selectionStart, selectionEnd, '*')
      : key === 'k' && event.shiftKey ? linkEdit(value, selectionStart, selectionEnd)
      : null;
    if (!change) return;
    event.preventDefault();
    apply(change);
  };

  return (
    <div className="kb-editor-source">
      <textarea
        ref={areaRef}
        className="kb-textarea"
        aria-label="Markdown 编辑器"
        aria-autocomplete="list"
        aria-controls={items.length ? listId : undefined}
        aria-activedescendant={items.length ? `${listId}-${index}` : undefined}
        placeholder="开始书写… 输入 [[ 链接笔记，# 添加标签"
        value={value}
        onChange={(event) => { onChange(event.target.value); refresh(event.target); }}
        onKeyDown={onKeyDown}
        onClick={(event) => refresh(event.currentTarget)}
        onKeyUp={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') refresh(event.currentTarget); }}
        onScroll={() => setCompletion(null)}
        onBlur={() => setCompletion(null)}
      />
      {completion && items.length > 0 && (
        <div id={listId} role="listbox" aria-label={completion.type === 'tag' ? '标签候选' : '笔记候选'} className="kb-complete" style={{ top: completion.top, left: completion.left }}>
          {items.map((item, i) => (
            <button
              key={`${item.insert}-${item.hint ?? ''}`}
              id={`${listId}-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === index}
              className="dshx-palette-item"
              // 阻止失焦，否则列表会在点击生效前关闭。
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => accept(item)}
            >
              <span className="dshx-palette-label">{item.label}</span>
              {item.hint && <span className="dshx-palette-hint">{item.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
