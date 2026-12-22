import type { AiDispatchAdmission } from '../domain/ai-dispatch.ts';

interface Props {
  t: (key: string) => string;
  session: AiDispatchAdmission | null;
  onOpenConversation?: (sessionId: string) => void;
  /** Offered once the prompt is admitted; before that the session picker can cancel. */
  onStop?: () => void;
}

/**
 * 等待 AI 回复时覆盖在目标输入区上的 loading 遮罩。
 * 会话受理后提供打开目标 DeepSeek 会话的入口；未受理前只显示加载状态。
 */
export function AiWaitVeil({ t, session, onOpenConversation, onStop }: Props) {
  const label = session?.label || '';
  const status = label ? t('aiWaitingIn').replace('{session}', label) : t('aiProcessing');
  const sessionId = session?.sessionId || '';
  return (
    <div className="mc-ai-veil">
      <span className="mc-ai-veil-status" role="status" aria-live="polite" title={status}>
        <span className="mc-spinner" aria-hidden="true" />
        <span className="mc-ai-veil-text">{status}</span>
      </span>
      {sessionId && onOpenConversation ? (
        <button
          type="button"
          className="mc-btn compact mc-ai-veil-open"
          title={label ? `${t('aiOpenConversation')}: ${label}` : t('aiOpenConversation')}
          onClick={() => onOpenConversation(sessionId)}
        >
          {t('aiOpenConversation')}
        </button>
      ) : null}
      {sessionId && onStop ? (
        <button type="button" className="mc-btn compact mc-ai-veil-stop" onClick={onStop}>
          {t('aiStopWaiting')}
        </button>
      ) : null}
    </div>
  );
}
