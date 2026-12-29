import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Button, Notice, SegmentedControl } from '../../../libs/ui/controls.tsx';
import { Icon } from '../../../libs/ui/icons.tsx';
import type { NoteLinkRef, SearchHit, TagTreeData, UserPreferences } from '../shared/contracts.ts';
import { callKb } from './api.ts';
import { Editor } from './Editor.tsx';
import { NoteIcon } from './icons.tsx';
import { MarkdownPreview } from './markdown-preview.tsx';
import { toggleTask } from '../../../libs/markdown/parse.ts';
import type { Notes, SaveStatus } from './use-notes.ts';

export const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: '已保存',
  saving: '保存中…',
  dirty: '有未保存修改',
  conflict: '冲突',
  error: '保存失败',
};

type Mode = UserPreferences['previewMode'];

export interface NotePaneProps {
  notes: Notes;
  narrow: boolean;
  contextOpen: boolean;
  jump: { line: number; nonce: number } | null;
  onBackToList: () => void;
  onToggleContext: () => void;
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
  onSaveCopy: () => void;
  onOpenLink: (link: NoteLinkRef) => void;
  onAnchor: (heading: string) => void;
  onTag: (tag: string) => void;
  isBusy: (key: string) => boolean;
}

function collectTagIds(tags: readonly TagTreeData[], out: string[] = []): string[] {
  for (const t of tags) {
    out.push(t.id);
    if (t.children?.length) collectTagIds(t.children, out);
  }
  return out;
}

export function NotePane(props: NotePaneProps) {
  const { notes, narrow, jump } = props;
  const { note, draft, status, conflict, history } = notes;
  const previewRef = useRef<HTMLDivElement>(null);
  const mode: Mode = narrow && notes.previewMode === 'split' ? 'edit' : notes.previewMode;

  useEffect(() => {
    if (!jump) return;
    previewRef.current?.querySelector(`[data-line="${jump.line}"]`)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [jump]);

  useEffect(() => { if (previewRef.current) previewRef.current.scrollTop = 0; }, [note?.path]);

  const vaultId = notes.vaultId;
  const loadTags = notes.loadTags;
  const tagIds = useMemo(() => collectTagIds(notes.data.tagTree ?? []), [notes.data.tagTree]);

  const queryNoteSuggestions = useCallback(async (q: string) => {
    if (!vaultId) return [];
    const { result } = await callKb<SearchHit[]>('note.quickOpen', { query: q, limit: 8, forCompletion: true }, { vaultId });
    return result.map((h) => ({ path: h.path, title: h.title, insert: h.insertText ?? h.path.replace(/\.md$/i, '') }));
  }, [vaultId]);

  const onTagCompletion = useCallback(() => {
    if (vaultId) void loadTags(vaultId);
  }, [vaultId, loadTags]);

  if (!note) return null;
  const bookmarked = notes.bookmarks.includes(note.path);
  const modes = ([
    { value: 'edit', label: '编辑' },
    { value: 'split', label: '分栏' },
    { value: 'preview', label: '阅读' },
  ] as const).filter((m) => !narrow || m.value !== 'split');
  const crumbs = note.path.replace(/\.md$/i, '').split('/');

  return (
    <>
      <div className="kb-editor-bar">
        {narrow && <Button variant="icon" size="sm" aria-label="返回列表" onClick={props.onBackToList}><Icon name="arrow-left" /></Button>}
        <Button variant="icon" size="sm" aria-label="后退" title="后退" disabled={history.index <= 0} onClick={() => void notes.travel(-1)}><NoteIcon name="back" /></Button>
        <Button variant="icon" size="sm" aria-label="前进" title="前进" disabled={history.index >= history.stack.length - 1} onClick={() => void notes.travel(1)}><NoteIcon name="forward" /></Button>
        <span className="kb-crumbs" title={note.path}>
          {crumbs.map((part, i) => <span key={i} className={i === crumbs.length - 1 ? 'is-current' : ''}>{part}</span>)}
        </span>
        <span className="dshx-toolbar-spacer" />
        <SegmentedControl<Mode> ariaLabel="编辑视图切换" size="sm" value={mode} onChange={notes.setPreviewMode} options={modes} />
        <Button variant="icon" size="sm" aria-label={bookmarked ? '取消收藏' : '收藏'} title={bookmarked ? '取消收藏' : '收藏'} aria-pressed={bookmarked} onClick={() => void notes.setBookmarks(bookmarked ? notes.bookmarks.filter((p) => p !== note.path) : [...notes.bookmarks, note.path])}>
          <NoteIcon name="bookmark" filled={bookmarked} />
        </Button>
        {!narrow && <Button variant="icon" size="sm" aria-label="移动到文件夹" title="移动到文件夹" onClick={props.onMove}><NoteIcon name="move" /></Button>}
        <Button variant="icon" size="sm" aria-label="重命名" title="重命名" busy={props.isBusy('rename')} onClick={props.onRename}><Icon name="edit" /></Button>
        <Button variant="icon" size="sm" aria-label="移入回收站" title="移入回收站" busy={props.isBusy('delete')} onClick={props.onDelete}><Icon name="trash" /></Button>
        <Button variant="icon" size="sm" aria-label="链接与大纲" title="链接与大纲" aria-pressed={props.contextOpen} onClick={props.onToggleContext}><Icon name="sidebar" /></Button>
      </div>

      {status === 'conflict' && conflict && (
        <div className="kb-inset">
          <Notice
            tone="warning"
            actions={<>
              <Button size="sm" variant="primary" onClick={notes.conflictKeepLocal}>保留本地并覆盖</Button>
              <Button size="sm" onClick={notes.conflictTakeDisk}>载入磁盘版本</Button>
              <Button size="sm" busy={props.isBusy('conflict-copy')} onClick={props.onSaveCopy}>另存为新笔记</Button>
            </>}
          >
            检测到外部修改冲突，请选择处理方式（确认前不覆盖）。
          </Notice>
        </div>
      )}
      {status === 'error' && (
        <div className="kb-inset">
          <Notice tone="error" actions={<Button size="sm" onClick={() => void notes.performSave()}>重试保存</Button>}>当前修改还没有保存成功。</Notice>
        </div>
      )}

      <div className={`kb-editor ${mode === 'split' ? 'split' : ''}`}>
        {mode !== 'preview' && (
          <Editor
            key={note.path}
            value={draft}
            onChange={notes.edit}
            tags={tagIds}
            queryNoteSuggestions={queryNoteSuggestions}
            onTagCompletion={onTagCompletion}
            jump={jump}
          />
        )}
        {mode !== 'edit' && (
          <div className="kb-preview" ref={previewRef}>
            <MarkdownPreview
              key={note.path}
              content={draft}
              links={note.links}
              vaultId={note.vaultId}
              notePath={note.path}
              linkRevision={notes.revision}
              onOpenLink={props.onOpenLink}
              onAnchor={props.onAnchor}
              onTag={props.onTag}
              onToggleTask={(line) => notes.edit(toggleTask(draft, line))}
            />
          </div>
        )}
      </div>
    </>
  );
}
