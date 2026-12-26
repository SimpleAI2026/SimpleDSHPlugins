import { useEffect, useRef } from 'react';
import type { CreatorMode } from '../../types.ts';
import toolViewCss from './tool-views.css';

export interface ToolRowCallbacks {
  t: (key: string) => string;
  onLiveUiCommand: (action: 'open' | 'close', mode?: CreatorMode, seq?: number) => void;
  onOpenPanel: () => void;
}

export function createToolViewComponents({ t, onLiveUiCommand, onOpenPanel }: ToolRowCallbacks) {
  const styles = <style data-plugin="dsh-mycreator-tool-views">{toolViewCss}</style>;
  function UiControlToolView(props: any) {
    const { phase, block, toolName } = props as { phase: string; block: any; toolName: string };
    const firstPhase = useRef(phase);
    const meta = phase === 'result' ? block?.meta : undefined;
    const action = meta?.uiAction === 'close' ? 'close' : meta?.uiAction === 'open' ? 'open' : undefined;
    const mode = meta?.mode as CreatorMode | undefined;
    const ok = meta?.ok === true;
    const seq = Number.isFinite(meta?.seq) ? meta.seq as number : undefined;

    useEffect(() => {
      // Only trigger UI switching when a live tool call transitions into 'result';
      // never hijack main panel during historical session replay.
      if (phase !== 'result' || firstPhase.current === 'result' || !ok || !action) return;
      onLiveUiCommand(action, mode, seq);
    }, [phase, ok, action, mode, seq]);

    const label = toolName === 'mycreator_close'
      ? (phase === 'result' ? (ok ? t('toolCloseRequested') : t('toolCloseNoClient')) : t('toolClosing'))
      : (phase === 'result' ? (ok ? `${t('toolOpenOk')}${mode ? ` (${mode})` : ''}` : t('toolOpenNoClient')) : t('toolOpening'));

    return (
      <div className={`mc-tool-row${phase === 'result' && !ok ? ' mc-tool-row--error' : ''}`} data-tool={toolName}>
        {styles}
        <span>✦</span>
        <span>{label}</span>
        {toolName === 'mycreator_open' ? (
          <button type="button" className="mc-btn mini" onClick={onOpenPanel}>
            {t('toolOpenConsole')}
          </button>
        ) : null}
      </div>
    );
  }

  function MediaToolView(props: any) {
    const { phase, block, toolName } = props as { phase: string; block: any; toolName: string };
    const meta = phase === 'result' ? block?.meta : undefined;
    const failed = phase === 'result' && block?.isError === true;
    const artifacts = Array.isArray(meta?.task?.artifacts) ? meta.task.artifacts : [];
    const firstImg = artifacts.find((a: any) => a && a.kind !== 'video' && a.url);
    const summary = meta?.summary || (failed ? t('toolGenerateFailed') : phase === 'result' ? t('toolDone') : t('toolCalling'));

    return (
      <div className={`mc-tool-row${failed ? ' mc-tool-row--error' : ''}`} data-tool={toolName}>
        {styles}
        <span>{toolName === 'mycreator_video' ? '▶' : '◈'}</span>
        <span>{summary}</span>
        {firstImg ? (
          <img className="mc-tool-thumb" src={firstImg.url} alt={t('toolPreviewAlt')} />
        ) : null}
        <button type="button" className="mc-btn mini" onClick={onOpenPanel}>
          {t('toolViewInConsole')}
        </button>
      </div>
    );
  }

  function ProjectToolView(props: any) {
    const { phase, block, toolName } = props as { phase: string; block: any; toolName: string };
    const meta = phase === 'result' ? block?.meta : undefined;
    const failed = phase === 'result' && (block?.isError === true || meta?.ok === false);
    const label = phase !== 'result' ? t('toolProjectRunning')
      : failed ? `${t('toolProjectFailed')}${meta?.error ? `: ${meta.error}` : ''}` : t('toolProjectDone');
    return (
      <div className={`mc-tool-row${failed ? ' mc-tool-row--error' : ''}`} data-tool={toolName}>
        {styles}
        <span>⌘</span>
        <span>{label}</span>
        <button type="button" className="mc-btn mini" onClick={onOpenPanel}>
          {t('toolOpenConsole')}
        </button>
      </div>
    );
  }

  return { UiControlToolView, MediaToolView, ProjectToolView };
}
