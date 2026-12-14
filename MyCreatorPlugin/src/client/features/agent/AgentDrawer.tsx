import { useEffect, useMemo, useRef, useState } from 'react';
import type { CreatorMode } from '../../types.ts';
import { JimengSelect } from '../../ui/JimengSelect.tsx';
import { MarkdownReader } from '../../ui/MarkdownReader.tsx';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';
import type { MirrorSnapshot, MirrorSource } from './mirror.ts';

interface Props {
  t: (key: string) => string;
  mode: CreatorMode;
  activeWorkspace: string;
  sessions: Array<{ id: string; title?: string; cwd?: string }>;
  selectedSessionId: string;
  onSelectSession: (id: string) => void;
  draftPrompt: string;
  onDraftPromptChange: (v: string) => void;
  onSend: (sessionId: string, text: string) => Promise<void>;
  onReturnToChat: () => void;
  onClose: () => void;
  /** 只读对话镜像来源；缺省时抽屉诚实降级 */
  mirror?: MirrorSource;
}

const MODE_PROMPTS: Record<CreatorMode, Array<{ labelKey: string; textKey: string }>> = {
  image: [
    { labelKey: 'agentQuickImagePolish', textKey: 'agentQuickImagePolishText' },
    { labelKey: 'agentQuickImageTurnaround', textKey: 'agentQuickImageTurnaroundText' },
  ],
  video: [
    { labelKey: 'agentQuickVideoShot', textKey: 'agentQuickVideoShotText' },
    { labelKey: 'agentQuickVideoTransition', textKey: 'agentQuickVideoTransitionText' },
  ],
  inspiration: [],
  game: [
    { labelKey: 'agentQuickGameLevel', textKey: 'agentQuickGameLevelText' },
    { labelKey: 'agentQuickGameArt', textKey: 'agentQuickGameArtText' },
  ],
  novel: [
    { labelKey: 'agentQuickNovelNext', textKey: 'agentQuickNovelNextText' },
    { labelKey: 'agentQuickNovelConsistency', textKey: 'agentQuickNovelConsistencyText' },
  ],
};

const REASON_KEYS: Record<string, string> = {
  noMirror: 'agentMirrorUnsupported',
  noBinding: 'agentMirrorNoBinding',
  noEventWindow: 'agentMirrorNoWindow',
};

function timeLabel(time: number | null): string {
  if (time === null) return '';
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function AgentDrawer({
  t,
  mode,
  activeWorkspace,
  sessions,
  selectedSessionId,
  onSelectSession,
  draftPrompt,
  onDraftPromptChange,
  onSend,
  onReturnToChat,
  onClose,
  mirror,
}: Props) {
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const [snapshot, setSnapshot] = useState<MirrorSnapshot | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dialogRef = useDialogFocus(true, onClose);

  const sessionOptions = useMemo(
    () => sessions.map((s) => ({
      value: s.id,
      label: s.title || s.id.slice(0, 12),
      description: s.cwd || s.id,
    })),
    [sessions],
  );

  // 只读镜像：读取事件窗口并订阅实时更新（不另建消息存储）
  useEffect(() => {
    if (!mirror || !selectedSessionId) {
      setSnapshot(null);
      return undefined;
    }
    const refresh = () => setSnapshot(mirror.read(selectedSessionId));
    refresh();
    const off = mirror.subscribe(selectedSessionId, refresh);
    return () => {
      off?.();
    };
  }, [mirror, selectedSessionId]);

  // 默认锚定最新；用户向上滚动后暂停锚定
  useEffect(() => {
    if (!atBottom) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [snapshot, atBottom]);

  const handleSend = async () => {
    const text = draftPrompt.trim();
    if (!text || !selectedSessionId || sending) return;
    setSending(true);
    setNotice('');
    setFailed(false);
    try {
      await onSend(selectedSessionId, text);
      onDraftPromptChange('');
      setNotice(t('agentSent'));
    } catch (err: any) {
      // 失败必须保留草稿并提供重试，不得显示为已发送
      setFailed(true);
      setNotice(err?.message || t('agentSendFailed'));
    } finally {
      setSending(false);
    }
  };

  const renderMirror = () => {
    if (!mirror || !selectedSessionId) {
      return (
        <div className="mc-drawer-empty">
          <span>{t(mirror ? 'agentMirrorNoBinding' : 'agentMirrorUnsupported')}</span>
          <button type="button" className="mc-btn" onClick={onReturnToChat}>{t('agentMirrorOpenChat')}</button>
        </div>
      );
    }
    if (!snapshot || snapshot.status === 'unavailable') {
      const reasonKey = REASON_KEYS[snapshot?.reason || 'noEventWindow'] || 'agentMirrorNoWindow';
      return (
        <div className="mc-drawer-empty">
          <span>{t(reasonKey)}</span>
          <button type="button" className="mc-btn" onClick={onReturnToChat}>{t('agentMirrorOpenChat')}</button>
        </div>
      );
    }
    if (snapshot.entries.length === 0) {
      return (
        <div className="mc-drawer-empty">
          <span>{t('agentMirrorEmpty')}</span>
          <button type="button" className="mc-btn" onClick={onReturnToChat}>{t('agentMirrorOpenChat')}</button>
        </div>
      );
    }
    const lastEntry = snapshot.entries[snapshot.entries.length - 1];
    const waiting = lastEntry?.kind === 'user' || lastEntry?.kind === 'tool';
    return (
      <div className="mc-stack gap-6 mc-mirror">
        <div
          className="mc-mirror-scroll"
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
          }}
        >
          {snapshot.truncated ? (
            <div className="mc-mirror-note">
              {t('agentMirrorRecentOnly').replace('{n}', String(snapshot.entries.length))}
            </div>
          ) : null}
          {snapshot.entries.map((entry, index) => {
            const key = `${entry.seq}-${index}`;
            if (entry.kind === 'tool') {
              return (
                <div key={key} className="mc-tool-row" title={entry.toolSummary}>
                  <span className="mc-tool-name">{entry.toolName}</span>
                  <span className="mc-ellipsis">{entry.toolSummary}</span>
                  <span className="mc-msg-time">{timeLabel(entry.time)}</span>
                </div>
              );
            }
            const previous = snapshot.entries[index - 1];
            const showTurn = entry.kind === 'user' && index > 0 && previous?.kind !== 'user';
            return (
              <div key={key} className="mc-stack tight">
                {showTurn ? (
                  <div className="mc-turn-divider">
                    <span>{timeLabel(entry.time)}</span>
                  </div>
                ) : null}
                <div className={`mc-msg ${entry.kind}`}>
                  <MarkdownReader content={entry.text} />
                  <span className="mc-msg-time">{timeLabel(entry.time)}</span>
                  {entry.streaming ? <span className="mc-msg-streaming">{t('agentMirrorStreaming')}</span> : null}
                </div>
              </div>
            );
          })}
          {waiting ? <div className="mc-msg-waiting">{t('agentMirrorWaiting')}</div> : null}
          {snapshot.unknownCount > 0 ? (
            <div className="mc-mirror-note">
              {t('agentMirrorUnknown').replace('{n}', String(snapshot.unknownCount))}
            </div>
          ) : null}
        </div>
        <div className="mc-mirror-foot">
          {atBottom ? null : (
            <button
              type="button"
              className="mc-btn compact"
              onClick={() => {
                setAtBottom(true);
                const el = scrollRef.current;
                if (el) el.scrollTop = el.scrollHeight;
              }}
            >
              {t('agentMirrorBackToLatest')}
            </button>
          )}
          <button type="button" className="mc-btn compact" onClick={onReturnToChat}>{t('agentMirrorOpenChat')}</button>
        </div>
      </div>
    );
  };

  return (
    <aside className="mc-drawer" ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('agentDrawerTitle')}>
      <div className="mc-drawer-head">
        <span>{t('agentDrawerTitle')}</span>
        <button type="button" className="mc-btn" onClick={onClose}>{t('close')}</button>
      </div>
      <div className="mc-drawer-body">
        <div className="mc-drawer-hint">{t('agentMirrorHint')}</div>
        <div className="mc-stack gap-6">
          <span>{t('agentTargetSession')}</span>
          {sessions.length > 0 ? (
            <JimengSelect
              value={selectedSessionId}
              options={sessionOptions}
              onChange={onSelectSession}
              width={310}
              searchable={sessions.length > 5}
              searchPlaceholder={t('agentSearchSessions')}
              ariaLabel={t('agentTargetSession')}
            />
          ) : (
            <div className="mc-drawer-empty">
              {t('agentNoSession')}
            </div>
          )}
        </div>

        {activeWorkspace ? (
          <div className="mc-meta">
            {t('agentCurrentWorkspace')}: <code className="mc-code">{activeWorkspace}</code>
          </div>
        ) : null}

        {renderMirror()}

        <div className="mc-stack gap-6">
          <span className="mc-meta">{t('agentQuickPrompts')}</span>
          <div className="mc-chip-list">
            {(MODE_PROMPTS[mode] || []).map((item) => (
              <button
                key={item.labelKey}
                type="button"
                className="mc-chip"
                onClick={() => onDraftPromptChange(t(item.textKey))}
              >
                {t(item.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <textarea
          className="mc-editor mc-drawer-textarea"
          value={draftPrompt}
          onChange={(e) => onDraftPromptChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={t('agentPromptPlaceholder')}
        />

        {notice ? (
          <div className={failed ? 'mc-notice error' : 'mc-inline-note'}>
            <span>{notice}</span>
            {failed ? (
              <button
                type="button"
                className="mc-btn compact"
                disabled={sending}
                onClick={() => void handleSend()}
              >
                {t('agentSendRetry')}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mc-row">
          <button
            type="button"
            className="mc-btn primary grow"
            disabled={sending || !selectedSessionId || !draftPrompt.trim()}
            onClick={() => void handleSend()}
          >
            {sending ? t('agentSending') : t('agentSend')}
          </button>
          <button type="button" className="mc-btn" onClick={onReturnToChat}>
            {t('agentOpenFullChat')}
          </button>
        </div>
      </div>
    </aside>
  );
}
