import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '../../../libs/ui/controls.tsx';
import { Modal } from '../../../libs/ui/dialog.tsx';
import { Icon } from '../../../libs/ui/icons.tsx';
import type { FolderFilesResult, FolderListing, FolderPickResult } from '../shared/contracts.ts';
import { callWx } from './api.ts';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** 应用内浏览文件夹（宿主只提供 browse 型选择器时使用）。 */
function BrowseDialog({ onDone }: { onDone: (path: string | null) => void }) {
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const load = useCallback(async (path?: string) => {
    const id = ++latest.current;
    setError('');
    try {
      const { result } = await callWx<FolderListing>('folder.browse', path ? { path } : {});
      if (id === latest.current) setListing(result);
    } catch (err) {
      if (id === latest.current) setError(errorText(err));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <Modal
      title="选择文件夹"
      onClose={() => onDone(null)}
      footer={
        <>
          <Button onClick={() => onDone(null)}>取消</Button>
          <Button variant="primary" disabled={!listing} onClick={() => listing && onDone(listing.path)}>选择此文件夹</Button>
        </>
      }
    >
      <div className="wx-folder-dialog">
        {listing && (
          <nav className="wx-crumbs" aria-label="当前位置">
            {listing.crumbs.map((crumb) => (
              <button key={crumb.path} type="button" onClick={() => void load(crumb.path)}>{crumb.name}</button>
            ))}
          </nav>
        )}
        {error && <div className="wx-dialog-error" role="alert">{error}</div>}
        <div className="wx-file-list">
          {listing?.entries.map((entry) => (
            <button key={entry.path} type="button" className="wx-file-row" onClick={() => void load(entry.path)}>
              <Icon name="folder" />
              <span className="wx-file-name">{entry.name}</span>
              <Icon name="chevron-right" size={14} />
            </button>
          ))}
          {listing && listing.entries.length === 0 && <div className="wx-file-empty">没有子文件夹。</div>}
        </div>
        {listing?.truncated && <div className="wx-file-empty">文件夹过多，只显示了一部分。</div>}
      </div>
    </Modal>
  );
}

/**
 * 让用户选择一个文件夹：优先系统对话框，其次应用内浏览；宿主没有选择器时才退回手动输入。
 * 返回 null 表示取消。把 element 渲染进组件树。
 */
export function useFolderPicker(promptPath: () => Promise<string | null>): { pickFolder: () => Promise<string | null>; element: ReactNode } {
  const [pending, setPending] = useState<{ resolve: (path: string | null) => void } | null>(null);
  const pickFolder = useCallback(async () => {
    const { result } = await callWx<FolderPickResult>('folder.pick');
    if (result.kind === 'native') return result.path;
    if (result.kind === 'browse') return new Promise<string | null>((resolve) => setPending({ resolve }));
    return promptPath();
  }, [promptPath]);
  const element = pending ? <BrowseDialog onDone={(path) => { setPending(null); pending.resolve(path); }} /> : null;
  return { pickFolder, element };
}

export function FolderFilesDialog({ folder, onOpen, onChangeFolder, onClose }: {
  folder: FolderFilesResult;
  onOpen: (path: string) => void;
  onChangeFolder: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title="选择要打开的文章"
      description={folder.path}
      onClose={onClose}
      footer={
        <>
          <Button variant="quiet" onClick={onChangeFolder}>换个文件夹…</Button>
          <Button onClick={onClose}>取消</Button>
        </>
      }
    >
      <div className="wx-folder-dialog">
        <div className="wx-file-list">
          {folder.files.map((file) => (
            <button key={file.path} type="button" className="wx-file-row" data-file={file.name} onClick={() => onOpen(file.path)}>
              <Icon name="file" />
              <span className="wx-file-name">{file.name}</span>
              <span className="wx-file-meta">{new Date(file.updatedAt).toLocaleDateString('zh-CN')}</span>
            </button>
          ))}
          {folder.files.length === 0 && <div className="wx-file-empty">这个文件夹里没有 Markdown 文件。</div>}
        </div>
        {folder.truncated && <div className="wx-file-empty">文件较多，只显示最近修改的 {folder.files.length} 个。</div>}
      </div>
    </Modal>
  );
}

export interface SaveTarget {
  title: string;
  description: string;
  initialFolder: string;
  initialName: string;
  confirmLabel: string;
  /** 抛出的错误显示在弹窗里，用户可改名或换文件夹后重试。 */
  onSave: (path: string) => Promise<void>;
}

export function SaveTargetDialog({ target, pickFolder, onClose }: {
  target: SaveTarget;
  pickFolder: () => Promise<string | null>;
  onClose: () => void;
}) {
  const [folder, setFolder] = useState(target.initialFolder);
  const [name, setName] = useState(target.initialName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const invalidName = /[\\/]/.test(name);
  const ready = Boolean(folder && name.trim() && !invalidName);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    void run(async () => {
      await target.onSave(`${folder.replace(/[\\/]+$/, '')}/${name.trim()}`);
      onClose();
    });
  };

  return (
    <Modal
      title={target.title}
      description={target.description}
      onClose={onClose}
      busy={busy}
      dismissOnBackdrop={false}
      initialFocusRef={nameRef}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>取消</Button>
          <Button variant="primary" type="submit" form={formId} disabled={!ready || busy}>{target.confirmLabel}</Button>
        </>
      }
    >
      <form id={formId} className="wx-folder-dialog" onSubmit={submit}>
        <div className="dshx-field">
          <span className="dshx-field-label">保存位置</span>
          <div className="wx-folder-field">
            <span className="wx-folder-path" title={folder}>{folder || '尚未选择文件夹'}</span>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void run(async () => {
                const picked = await pickFolder();
                if (picked) setFolder(picked);
              })}
            >
              <Icon name="folder" size={14} />选择文件夹…
            </Button>
          </div>
        </div>
        <label className="dshx-field">
          <span className="dshx-field-label">文件名</span>
          <input ref={nameRef} className="dshx-input" value={name} spellCheck={false} onChange={(e) => setName(e.target.value)} />
        </label>
        {invalidName && <div className="wx-dialog-error" role="alert">文件名不能包含斜杠。</div>}
        {error && <div className="wx-dialog-error" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}
