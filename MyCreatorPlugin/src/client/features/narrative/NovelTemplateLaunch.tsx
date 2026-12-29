import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { NovelTemplateOption } from '../../../shared/novel-template.ts';
import { MarkdownReader } from '../../ui/MarkdownReader.tsx';
import { NovelCreateForm } from './NovelCreateForm.tsx';
import { PendingCreationsList } from './NovelPendingList.tsx';
import {
  errorMessage, formatNovelText, isNovelPendingItem, type NovelLibraryBridge, type NovelPendingItem, type NovelWorkCard,
} from './novel-library-model.ts';
import { isTemplateWork } from './novel-template-launch-model.ts';
import libraryCss from './novel-library.css';

type State = { kind: 'loading' } | { kind: 'empty'; pending: boolean }
  | { kind: 'choose'; works: NovelWorkCard[] } | { kind: 'unavailable'; work: NovelWorkCard }
  | { kind: 'error'; message: string; code?: string };

/** Read-only: lets the author read the outline before choosing a folder. */
function NovelTemplatePreview({ t, call, templateId }: NovelLibraryBridge & { templateId: string }) {
  const heading = useId();
  const [preview, setPreview] = useState<{ state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; outline: string }>({ state: 'loading' });
  const [revision, setRevision] = useState(0);
  const failed = t('novelTemplatePreviewFailed');

  useEffect(() => {
    const controller = new AbortController();
    void call('novel_template_preview', { templateId }, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      if (typeof response?.outline !== 'string' || !response.outline) throw new Error(failed);
      setPreview({ state: 'ready', outline: response.outline });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setPreview({ state: 'error', message: errorMessage(cause, failed) });
    });
    return () => controller.abort();
  }, [call, templateId, failed, revision]);

  return (
    <section className="mc-novel-template-preview" aria-labelledby={heading}>
      <h2 id={heading}>{t('novelTemplatePreviewTitle')}</h2>
      {preview.state === 'loading' ? <p role="status" className="mc-meta">{t('novelTemplatePreviewLoading')}</p> : null}
      {preview.state === 'error' ? <div role="alert" className="mc-notice error mc-novel-library-card-notice">
        <div className="mc-novel-library-field">
          <strong>{failed}</strong>
          {preview.message !== failed ? <span>{preview.message}</span> : null}
        </div>
        <button type="button" className="mc-btn" onClick={() => { setPreview({ state: 'loading' }); setRevision((current) => current + 1); }}>{t('retry')}</button>
      </div> : null}
      {preview.state === 'ready' ? <div className="mc-novel-template-preview-body" tabIndex={0} role="region" aria-labelledby={heading}>
        <MarkdownReader content={preview.outline} />
      </div> : null}
    </section>
  );
}

export function NovelTemplateLaunch({ t, call, template, onOpenWork }: NovelLibraryBridge & {
  template: NovelTemplateOption;
  onOpenWork: (work: NovelWorkCard) => void;
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  const [attempts] = useState(() => new Map<string, string>());
  const [selected, setSelected] = useState('');
  const [choiceBusy, setChoiceBusy] = useState(false);
  const [choiceError, setChoiceError] = useState('');
  const [pendingItems, setPendingItems] = useState<NovelPendingItem[] | null>(null);
  const choiceRequest = useRef<AbortController | null>(null);
  const launchSection = useRef<HTMLElement>(null);
  const choicesId = useId();
  const choicesHint = useId();
  const { id: templateId } = template;
  const failed = t('novelTemplateTargetFailed');
  const unavailable = t('novelTemplateTargetUnavailable');

  const acceptWork = useCallback((work: NovelWorkCard) => {
    if (work.available) onOpenWork(work);
    else setState({ kind: 'unavailable', work });
  }, [onOpenWork]);

  useEffect(() => {
    const controller = new AbortController();
    void call('novel_template_target', { templateId }, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      if (response?.state === 'ready' && isTemplateWork(response.work, templateId)) {
        acceptWork(response.work);
      } else if (response?.state === 'choose' && Array.isArray(response.works) && response.works.length > 1
          && response.works.every((entry: unknown) => isTemplateWork(entry, templateId))
          && new Set(response.works.map((entry: NovelWorkCard) => entry.novelId)).size === response.works.length) {
        setState({ kind: 'choose', works: response.works });
      } else if (response?.state === 'empty' && (response.pending === undefined || response.pending === true)) {
        setState({ kind: 'empty', pending: response.pending === true });
      } else {
        throw new Error(failed);
      }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setState({
        kind: 'error',
        message: errorMessage(cause, failed),
        code: (cause as { code?: string } | null)?.code,
      });
    });
    return () => controller.abort();
  }, [call, templateId, acceptWork, revision, failed]);

  const pendingLookupKey = state.kind === 'empty' && state.pending ? 'pending-empty'
    : state.kind === 'error' && state.code === 'novel_template_initialization_pending' ? 'pending-error' : '';
  useEffect(() => {
    if (!pendingLookupKey) { setPendingItems(null); return undefined; }
    const controller = new AbortController();
    setPendingItems(null);
    void call('novel_library_pending', undefined, controller.signal).then((response) => {
      if (controller.signal.aborted || !Array.isArray(response?.pending)) return;
      setPendingItems((response.pending as unknown[]).filter(isNovelPendingItem).filter((item) => item.templateId === templateId));
    }).catch(() => {
      if (!controller.signal.aborted) setPendingItems([]);
    });
    return () => controller.abort();
  }, [call, templateId, pendingLookupKey, revision]);

  useEffect(() => () => choiceRequest.current?.abort(), []);

  const recheck = () => {
    if (choiceRequest.current) return;
    launchSection.current?.focus({ preventScroll: true });
    setSelected('');
    setChoiceError('');
    setState({ kind: 'loading' });
    setRevision((current) => current + 1);
  };

  const confirmChoice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (choiceRequest.current || state.kind !== 'choose' || !state.works.some((work) => work.available && work.novelId === selected)) return;
    const controller = new AbortController();
    choiceRequest.current = controller;
    setChoiceError('');
    setChoiceBusy(true);
    try {
      const response = await call('novel_template_target', { templateId, novelId: selected }, controller.signal);
      if (controller.signal.aborted) return;
      if (response?.state !== 'ready' || !isTemplateWork(response.work, templateId) || response.work.novelId !== selected) throw new Error(failed);
      acceptWork(response.work);
    } catch (cause) {
      if (!controller.signal.aborted) setChoiceError(errorMessage(cause, failed));
    } finally {
      if (choiceRequest.current === controller) choiceRequest.current = null;
      if (!controller.signal.aborted) setChoiceBusy(false);
    }
  };

  return (
    <section className="mc-wrap mc-novel-template-launch" aria-label={t(template.labelKey)} ref={launchSection} tabIndex={-1}>
      <style data-plugin="dsh-mycreator-novel-library">{libraryCss}</style>
      {state.kind === 'loading' ? <p role="status" className="mc-meta">{t('novelTemplateTargetLoading')}</p> : null}
      {state.kind === 'error' || state.kind === 'unavailable' ? (
        <div role="alert" className="mc-notice error mc-novel-library-card-notice">
          <div className="mc-novel-library-field">
            <strong>{state.kind === 'unavailable' ? unavailable : failed}</strong>
            {state.kind === 'unavailable' ? <span>{state.work.title}</span> : null}
            {state.kind === 'unavailable' && state.work.error?.message ? <span>{state.work.error.message}</span> : null}
            {state.kind === 'error' && state.message !== failed ? <span>{state.message}</span> : null}
          </div>
          <button type="button" className="mc-btn" onClick={recheck}>{t('retry')}</button>
        </div>
      ) : null}
      {state.kind === 'empty' ? <>
        <div className="mc-novel-library-field mc-meta">
          <span className="mc-novel-template-tag">{formatNovelText(t('novelLibraryTemplateStructure'), { structure: t(template.structureKey) })}</span>
          <p>{t(template.descriptionKey)}</p>
          <p>{t('novelLibraryTemplatePrefill')}</p>
        </div>
        {state.pending && pendingItems === null ? <p role="status" className="mc-meta">{t('novelLibraryLoading')}</p> : null}
        <div className="mc-novel-template-body">
          {!state.pending || pendingItems !== null ? (
            <NovelCreateForm
              key={state.pending && pendingItems?.[0] ? `pending-${pendingItems[0].novelId}` : `fresh-${revision}`}
              mode="template" t={t} call={call} attempts={attempts} template={template} pending={state.pending}
              pendingItems={pendingItems ?? undefined} onRecheck={recheck} onCreated={acceptWork}
            />
          ) : null}
          <NovelTemplatePreview t={t} call={call} templateId={templateId} />
        </div>
      </> : null}
      {state.kind === 'error' && state.code === 'novel_template_initialization_pending' && pendingItems !== null ? (
        <PendingCreationsList t={t} call={call} items={pendingItems} templateLabel={() => t(template.labelKey)} onDiscarded={() => recheck()} />
      ) : null}
      {state.kind === 'choose' ? (
        <form className="mc-novel-create-inline" onSubmit={(event) => void confirmChoice(event)}>
          <fieldset className="mc-novel-target-choices" aria-describedby={choicesHint} disabled={choiceBusy}>
            <legend>{t('novelTemplateTargetChoose')}</legend>
            <p id={choicesHint} className="mc-meta">{t('novelTemplateTargetChooseHint')}</p>
            {state.works.map((work) => (
              <label key={work.novelId} className="mc-novel-target-option">
                <input type="radio" name={choicesId} value={work.novelId} checked={selected === work.novelId}
                  disabled={!work.available} onChange={() => { setSelected(work.novelId); setChoiceError(''); }} />
                <span>
                  <strong>{work.title}</strong>
                  {state.works.some((other) => other !== work && other.title === work.title) ? <span className="mc-meta">{work.workspaceId}</span> : null}
                  {!work.available ? <span className="mc-meta">{errorMessage(work.error, t('novelLibraryUnavailable'))}</span> : null}
                </span>
              </label>
            ))}
          </fieldset>
          {choiceError || state.works.some((work) => !work.available) ? <div role={choiceError ? 'alert' : undefined}
            className={`mc-notice ${choiceError ? 'error' : 'warning'} mc-novel-library-card-notice`}>
            <span>{choiceError || t('novelLibraryUnavailable')}</span>
            <button type="button" className="mc-btn" disabled={choiceBusy} onClick={recheck}>{t('retry')}</button>
          </div> : null}
          <div className="mc-row">
            <button type="submit" className="mc-btn primary" disabled={!selected || choiceBusy} aria-busy={choiceBusy}>{t('novelTemplateTargetUse')}</button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
