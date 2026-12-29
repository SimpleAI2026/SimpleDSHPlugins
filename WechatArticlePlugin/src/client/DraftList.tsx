import type { ReactNode } from 'react';
import { Button } from '../../../libs/ui/controls.tsx';
import { Icon, type IconName } from '../../../libs/ui/icons.tsx';
import { Popover } from '../../../libs/ui/popover.tsx';
import type { DraftSummary } from '../shared/contracts.ts';
import { PluginIcon } from './icons.tsx';

export type DraftAction =
  | 'copy-wechat'
  | 'copy-markdown'
  | 'copy-html'
  | 'save-source'
  | 'save-as'
  | 'export-html'
  | 'rename'
  | 'delete';

interface MenuEntry {
  action: DraftAction;
  icon: IconName;
  label: string;
}

const MENU: ReadonlyArray<readonly MenuEntry[]> = [
  [
    { action: 'copy-wechat', icon: 'copy', label: '复制到公众号' },
    { action: 'copy-markdown', icon: 'copy', label: '复制为 Markdown' },
    { action: 'copy-html', icon: 'copy', label: '复制为 HTML 代码' },
  ],
  [
    { action: 'save-source', icon: 'check', label: '保存到原文件' },
    { action: 'save-as', icon: 'file', label: '另存为…' },
    { action: 'export-html', icon: 'download', label: '导出 HTML…' },
  ],
  [
    { action: 'rename', icon: 'edit', label: '重命名…' },
    { action: 'delete', icon: 'trash', label: '删除…' },
  ],
];

interface DraftListProps {
  drafts: DraftSummary[];
  activeId: string | undefined;
  loaded: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  onNew: () => void;
  onOpenFolder: () => void;
  onSelect: (id: string) => void;
  /** 必须同步调用到剪贴板写入，不能在外层先 await。 */
  onAction: (action: DraftAction, item: DraftSummary) => void;
}

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function DraftList({ drafts, activeId, loaded, query, onQueryChange, onNew, onOpenFolder, onSelect, onAction }: DraftListProps) {
  const needle = query.trim().toLowerCase();
  const visible = needle ? drafts.filter((item) => item.title.toLowerCase().includes(needle)) : drafts;

  const menu = (item: DraftSummary, close: () => void): ReactNode =>
    MENU.map((group, index) => (
      <div key={index} className="wx-menu-group" role="group">
        {group
          .filter((entry) => entry.action !== 'save-source' || item.sourcePath)
          .map((entry) => (
            <button
              key={entry.action}
              type="button"
              role="menuitem"
              className={`dshx-menu-item${entry.action === 'delete' ? ' wx-menu-danger' : ''}`}
              data-action={entry.action}
              onClick={() => {
                close();
                onAction(entry.action, item);
              }}
            >
              <Icon name={entry.icon} size={14} />
              {entry.label}
            </button>
          ))}
      </div>
    ));

  return (
    <aside className="wx-drafts" aria-label="草稿列表">
      <div className="wx-drafts-head">
        <strong>草稿（{drafts.length}）</strong>
        <div className="wx-drafts-entry">
          <Button size="sm" onClick={onNew} disabled={!loaded}>
            <Icon name="plus" size={14} />新建
          </Button>
          <Button size="sm" onClick={onOpenFolder} disabled={!loaded}>
            <Icon name="folder" size={14} />打开文件夹
          </Button>
        </div>
      </div>
      <div className="wx-drafts-search">
        <Icon name="search" size={14} />
        <input type="search" aria-label="搜索草稿标题" placeholder="搜索标题" value={query} onChange={(e) => onQueryChange(e.target.value)} />
      </div>
      <div className="wx-draft-list" role="list" aria-label="草稿">
        {drafts.length === 0 && <div className="wx-drafts-empty">还没有草稿。点击「新建」开始写第一篇文章。</div>}
        {drafts.length > 0 && visible.length === 0 && <div className="wx-drafts-empty">没有匹配「{query.trim()}」的草稿。</div>}
        {visible.map((item) => {
          const isActive = item.id === activeId;
          return (
            <div key={item.id} className={`wx-draft-item${isActive ? ' is-active' : ''}`} role="listitem" data-draft-id={item.id}>
              <button type="button" className="wx-draft-main" aria-current={isActive ? 'true' : undefined} onClick={() => onSelect(item.id)}>
                <span className="wx-draft-title">{item.title}</span>
                <span className="wx-draft-meta">
                  {formatUpdatedAt(item.updatedAt)}
                  {item.sourcePath ? ' · 本地文件' : ''}
                </span>
              </button>
              <Popover label={`${item.title} 的操作`} role="menu" align="end" triggerClassName="wx-draft-more" trigger={<PluginIcon name="more" size={16} />}>
                {(close) => menu(item, close)}
              </Popover>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
