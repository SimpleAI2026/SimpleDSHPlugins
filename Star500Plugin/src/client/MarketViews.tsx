import { Fragment, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { formatStars, isSafeHttpUrl } from './filter.ts';

type RankedEntry = { id: string; rank: number; name: string; stars: number };

function RankBadge({ rank }: { rank: number }) {
  return <span className="s500-rank" title={`Star 排名第 ${rank}`} aria-label={`Star 排名第 ${rank}`}>#{rank}</span>;
}

export function StarCount({ stars, exact = false }: { stars: number; exact?: boolean }) {
  return (
    <span className="s500-stars" title={`GitHub Stars：${stars}`} aria-label={`GitHub Stars ${stars}`}>
      <span aria-hidden="true">★</span> {exact ? stars.toLocaleString('en-US') : formatStars(stars)}
    </span>
  );
}

function ExternalLinkIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M5 11 11 5M5.5 5H11v5.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d="m4.5 4.5 7 7m0-7-7 7" />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M13 8H3m4-4L3 8l4 4" />
    </svg>
  );
}

export function ExternalLink({ href, name, showUrl = false }: { href: string; name: string; showUrl?: boolean }) {
  if (!isSafeHttpUrl(href)) return null;
  return (
    <a className={`s500-link${showUrl ? ' s500-modal-repo' : ''}`} href={href} target="_blank"
      rel="noopener noreferrer" aria-label={`${name} 的 GitHub 仓库`}>
      <span>{showUrl ? href : 'GitHub 仓库'}</span><ExternalLinkIcon />
    </a>
  );
}

function NameWithBreaks({ name }: { name: string }) {
  return (
    <>
      {name.split(/(?<=[/#_-])/).map((part, index) => (
        <Fragment key={index}>{part}<wbr /></Fragment>
      ))}
    </>
  );
}

const CARD_CONTROL = 'button, a, input, textarea, select, label, [role="button"], .s500-install-panel';

export function MarketCard({ entry, description, href, meta, action, children, onOpen }: {
  entry: RankedEntry;
  description: string;
  href: string;
  meta: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  onOpen: (opener: HTMLElement) => void;
}) {
  return (
    <article className="s500-card" data-rank={entry.rank} data-plugin-id={entry.id} tabIndex={0} aria-haspopup="dialog"
      title="点击查看详情"
      onClick={(event) => {
        if ((event.target as HTMLElement | null)?.closest(CARD_CONTROL)) return;
        const selection = event.currentTarget.ownerDocument.getSelection?.();
        if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
        onOpen(event.currentTarget);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        onOpen(event.currentTarget);
      }}>
      <header className="s500-card-head">
        <RankBadge rank={entry.rank} />
        <h3 className="s500-name" title={entry.name}><NameWithBreaks name={entry.name} /></h3>
        {action}
      </header>
      <div className="s500-meta">{meta}</div>
      <p className="s500-desc" title={description}>{description}</p>
      {children}
      <footer className="s500-card-foot">
        <StarCount stars={entry.stars} />
        <ExternalLink href={href} name={entry.name} />
      </footer>
    </article>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function MarketDialog({ entry, opener, fallback, onClose, children }: {
  entry: RankedEntry;
  opener: HTMLElement | null;
  fallback?: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const doc = dialog.ownerDocument;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = dialog.querySelectorAll<HTMLElement>(FOCUSABLE);
      const first = items[0];
      const last = items[items.length - 1];
      const edge = event.shiftKey ? first : last;
      const wrapTo = event.shiftKey ? last : first;
      if (wrapTo && (doc.activeElement === edge || !dialog.contains(doc.activeElement))) {
        event.preventDefault();
        wrapTo.focus();
      }
    };
    doc.addEventListener('keydown', onKey);
    const prevOverflow = doc.body.style.overflow;
    doc.body.style.overflow = 'hidden';
    return () => {
      doc.removeEventListener('keydown', onKey);
      doc.body.style.overflow = prevOverflow;
      const target = opener?.isConnected && !opener.closest('[hidden]') ? opener : fallback?.current;
      if (target?.isConnected && !target.closest('[hidden]')) target.focus({ preventScroll: true });
    };
  }, [opener, fallback, onClose]);

  return (
    <div className="s500-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div ref={dialogRef} className="s500-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} data-plugin-id={entry.id}>
        <header className="s500-modal-head">
          <RankBadge rank={entry.rank} />
          <h3 className="s500-modal-title" id={titleId}>{entry.name}</h3>
          <button ref={closeRef} type="button" className="s500-modal-close" aria-label="关闭详情" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <div className="s500-modal-body">{children}</div>
      </div>
    </div>
  );
}

const VIEW_MODES = [['card', '卡片视图'], ['list', '列表视图']] as const;
export type ViewMode = (typeof VIEW_MODES)[number][0];

function ViewIcon({ mode }: { mode: ViewMode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {mode === 'card' ? (
        <path d="M2 2h4.5v4.5H2zm7.5 0H14v4.5H9.5zM2 9.5h4.5V14H2zm7.5 0H14V14H9.5z" />
      ) : (
        <path d="M2.25 3.5h.5m2.5 0h8.5m-11.5 4.5h.5m2.5 0h8.5m-11.5 4.5h.5m2.5 0h8.5" />
      )}
    </svg>
  );
}

export function MarketToolbar({ active = true, toolbar, search, label, query, mode, onQuery, onMode }: {
  active?: boolean;
  toolbar: RefObject<HTMLDivElement | null>;
  search: RefObject<HTMLInputElement | null>;
  label: string;
  query: string;
  mode: ViewMode;
  onQuery: (next: string) => void;
  onMode: (next: ViewMode) => void;
}) {
  const viewSwitch = useRef<HTMLDivElement>(null);
  const [dismissViewTip, setDismissViewTip] = useState(false);
  useEffect(() => {
    const controls = viewSwitch.current;
    if (!active || !controls) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && controls.querySelector('button:is(:hover, :focus-visible)')) setDismissViewTip(true);
    };
    controls.ownerDocument.addEventListener('keydown', dismiss);
    return () => controls.ownerDocument.removeEventListener('keydown', dismiss);
  }, [active]);

  return (
    <div className="s500-toolbar" ref={toolbar}>
      <input type="search" ref={search} className="s500-search" placeholder={`${label}…`} aria-label={label}
        value={query} onChange={(event) => onQuery(event.currentTarget.value)} />
      <div className="s500-view-switch" ref={viewSwitch} role="group" aria-label="显示方式" data-tip-dismissed={dismissViewTip || undefined}>
        {VIEW_MODES.map(([viewMode, text]) => (
          <button key={viewMode} type="button" aria-label={text} data-tooltip={text}
            aria-pressed={mode === viewMode} onClick={() => onMode(viewMode)}
            onMouseEnter={() => setDismissViewTip(false)} onFocus={() => setDismissViewTip(false)}>
            <ViewIcon mode={viewMode} />
          </button>
        ))}
      </div>
    </div>
  );
}
