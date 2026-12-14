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
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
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
  call,
  onReturnToChat,
  onClose,
  mirror,
}: Props) {
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'quick' | 'agent'>('quick');
  const [textModels, setTextModels] = useState<any[]>([]);
  const [modelKey, setModelKey] = useState('');
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelError, setModelError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [quickResult, setQuickResult] = useState<any>(null);
  const abortRef = useRef<AbortController | null>(null);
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

  const modelOptions = useMemo(() => textModels.map((model) => ({
    value: JSON.stringify([model.provider, model.id]),
    label: model.name || model.id,
    description: model.providerName || model.provider,
  })), [textModels]);

  useEffect(() => {
    if (drawerMode !== 'quick') return undefined;
    let active = true;
    setModelsLoading(true);
    setModelError('');
    void call('llm_models').then((res) => {
      if (!active) return;
      const nextModels = Array.isArray(res.models) ? res.models : [];
      setTextModels(nextModels);
      setModelKey((current) => nextModels.some((model: any) => JSON.stringify([model.provider, model.id]) === current)
        ? current
        : nextModels[0] ? JSON.stringify([nextModels[0].provider, nextModels[0].id]) : '');
      if (!res.available || nextModels.length === 0) setModelError(t('quickUnavailable'));
    }).catch((error) => {
      if (!active) return;
      setTextModels([]);
      setModelKey('');
      setModelError(error?.message || t('quickUnavailable'));
    }).finally(() => {
      if (active) setModelsLoading(false);
    });
    return () => { active = false; };
  }, [call, drawerMode]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const switchDrawerMode = (next: 'quick' | 'agent') => {
    if (next !== drawerMode) abortRef.current?.abort();
    setNotice('');
    setFailed(false);
    setDrawerMode(next);
  };

  // 只读镜像：读取事件窗口并订阅实时更新（不另建消息存储）
  useEffect(() => {
    if (drawerMode !== 'agent' || !mirror || !selectedSessionId) {
      setSnapshot(null);
      return undefined;
    }
    const refresh = () => setSnapshot(mirror.read(selectedSessionId));
    refresh();
    const off = mirror.subscribe(selectedSessionId, refresh);
    return () => {
      off?.();
    };
  }, [drawerMode, mirror, selectedSessionId]);

  // 默认锚定最新；用户向上滚动后暂停锚定
  useEffect(() => {
    if (!atBottom) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [snapshot, atBottom]);

  const handleQuickGenerate = async () => {
    const text = draftPrompt.trim();
    if (!text || !modelKey || generating) return;
    const [provider, model] = JSON.parse(modelKey) as [string, string];
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);
    setNotice('');
    setFailed(false);
    setQuickResult(null);
    try {
      const res = await call('llm_generate', { provider, model, prompt: text, mode }, controller.signal);
      if (controller.signal.aborted) return;
      setQuickResult(res.result);
      onDraftPromptChange('');
    } catch (err: any) {
      const cancelled = controller.signal.aborted || err?.name === 'AbortError' || err?.code === 'ABORTED' || err?.code === 'llm_aborted';
      setFailed(!cancelled);
      setNotice(cancelled ? t('quickCancelled') : err?.message || t('quickFailed'));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setGenerating(false);
      }
    }
  };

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

  const renderQuick = () => (
    <div className="mc-stack gap-6 mc-quick-generate">
      <div className="mc-drawer-hint">{t('quickHint')}</div>
      {modelsLoading ? (
        <div className="mc-quick-loading" role="status" aria-live="polite">
          <span className="mc-loading-spinner" aria-hidden="true" />
          <span>{t('quickModelsLoading')}</span>
        </div>
      ) : null}
      {!modelsLoading && modelOptions.length > 0 ? (
        <div className="mc-stack gap-6">
          <span>{t('quickModel')}</span>
          <JimengSelect
            value={modelKey}
            options={modelOptions}
            onChange={setModelKey}
            width={310}
            searchable={modelOptions.length > 5}
            searchPlaceholder={t('quickModelSearch')}
            ariaLabel={t('quickModel')}
            disabled={generating}
          />
        </div>
      ) : null}
      {!modelsLoading && modelOptions.length === 0 ? (
        <div className="mc-drawer-empty">{modelError || t('quickUnavailable')}</div>
      ) : null}
      {generating ? (
        <div className="mc-quick-loading" role="status" aria-live="polite">
          <span className="mc-loading-spinner" aria-hidden="true" />
          <span>{t('quickGenerating')}</span>
          <button type="button" className="mc-btn compact" onClick={() => abortRef.current?.abort()}>{t('quickCancel')}</button>
        </div>
      ) : null}
      {quickResult ? (
        <section className="mc-quick-result" aria-label={t('quickResult')}>
          <strong>{t('quickResult')}</strong>
          <MarkdownReader content={quickResult.text} />
          {quickResult.truncated ? <span className="mc-inline-note">{t('quickTruncated')}</span> : null}
        </section>
      ) : null}
    </div>
  );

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
        <div className="mc-drawer-modes" role="tablist" aria-label={t('agentDrawerTitle')}>
          <button type="button" role="tab" aria-selected={drawerMode === 'quick'} className={drawerMode === 'quick' ? 'active' : ''} onClick={() => switchDrawerMode('quick')}>
            {t('quickMode')}
          </button>
          <button type="button" role="tab" aria-selected={drawerMode === 'agent'} className={drawerMode === 'agent' ? 'active' : ''} onClick={() => switchDrawerMode('agent')}>
            {t('agentMode')}
          </button>
        </div>

        {drawerMode === 'quick' ? renderQuick() : (
          <>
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
          </>
        )}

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
              void (drawerMode === 'quick' ? handleQuickGenerate() : handleSend());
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
                disabled={sending || generating}
                onClick={() => void (drawerMode === 'quick' ? handleQuickGenerate() : handleSend())}
              >
                {t(drawerMode === 'quick' ? 'quickRetry' : 'agentSendRetry')}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mc-row">
          <button
            type="button"
            className="mc-btn primary grow"
            disabled={drawerMode === 'quick'
              ? generating || !modelKey || !draftPrompt.trim()
              : sending || !selectedSessionId || !draftPrompt.trim()}
            onClick={() => void (drawerMode === 'quick' ? handleQuickGenerate() : handleSend())}
          >
            {drawerMode === 'quick'
              ? generating ? t('quickGenerating') : t('quickGenerate')
              : sending ? t('agentSending') : t('agentSend')}
          </button>
          <button type="button" className="mc-btn" onClick={onReturnToChat}>
            {t('agentOpenFullChat')}
          </button>
        </div>
      </div>
    </aside>
  );
}
