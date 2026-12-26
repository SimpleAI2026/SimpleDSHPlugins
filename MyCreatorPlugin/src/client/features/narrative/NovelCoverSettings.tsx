import { useEffect, useRef, useState } from 'react';
import { MAX_NOVEL_COVER_BYTES, MAX_NOVEL_COVER_EDGE, MAX_NOVEL_COVER_PIXELS } from '../../../shared/novel-cover.ts';
import { readImageFileAsDataUrl } from '../../domain/image-picker.ts';
import { imageProcessingIssue, inspectImageBlob, LOCAL_IMAGE_MIME_TYPES, withImageProcessingSlot } from '../../domain/image-processing.ts';
import { ModeIcon } from '../../ui/Icons.tsx';
import { NovelLibraryDialog } from './NovelLibraryDialog.tsx';
import { errorMessage, formatNovelText, type NovelLibraryBridge, type NovelWorkCard } from './novel-library-model.ts';

export function novelCoverDataUrl(value: unknown): string | null {
  return typeof value === 'string'
    && value.length <= Math.ceil(MAX_NOVEL_COVER_BYTES / 3) * 4 + 24
    && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value) ? value : null;
}

export function NovelCoverArt({ data, onLoad, onError }: { data: string | null; onLoad?: () => void; onError?: () => void }) {
  const [brokenImage, setBrokenImage] = useState<string | null>(null);
  return (
    <span className="mc-novel-library-cover" aria-hidden="true">
      {data && brokenImage !== data ? <img alt="" src={data} decoding="async" onLoad={onLoad} onError={() => {
        setBrokenImage(data);
        onError?.();
      }} /> : <ModeIcon mode="novel" size={38} />}
    </span>
  );
}

async function readLocalCover(file: File, signal: AbortSignal): Promise<string> {
  if (file.size > MAX_NOVEL_COVER_BYTES) throw new Error('novelLibraryCoverTooLarge');
  return withImageProcessingSlot(async () => {
    const { blob, meta } = await inspectImageBlob(file, signal);
    if (Math.max(meta.width, meta.height) > MAX_NOVEL_COVER_EDGE || meta.width * meta.height > MAX_NOVEL_COVER_PIXELS) {
      throw new Error('imagePickerUnsafePixels');
    }
    return readImageFileAsDataUrl(blob, signal);
  }, signal);
}

export function NovelCoverSettings({ t, call, work, onClose, onSaved }: NovelLibraryBridge & {
  work: NovelWorkCard;
  onClose: () => void;
  onSaved: (data: string | null) => void;
}) {
  const [cover, setCover] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState<{ data: string; decoded: boolean }>();
  const [selecting, setSelecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const fileReader = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const writing = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      fileReader.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void call('novel_library_cover', { novelId: work.novelId }, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      const data = novelCoverDataUrl(response?.cover);
      if (!data && response?.cover !== null) throw new Error(t('novelLibraryCoverReadFailed'));
      setCover(data);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setLoadError(errorMessage(cause, t('novelLibraryCoverReadFailed')));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [call, t, work.novelId, revision]);

  const selectFile = async (file: File) => {
    fileReader.current?.abort();
    const controller = new AbortController();
    fileReader.current = controller;
    setSelecting(true);
    setDraft(undefined);
    setError('');
    try {
      const data = await readLocalCover(file, controller.signal);
      if (!controller.signal.aborted) setDraft({ data, decoded: false });
    } catch (cause) {
      if (!controller.signal.aborted) {
        const issue = imageProcessingIssue(cause);
        setError(t(cause instanceof Error && cause.message === 'novelLibraryCoverTooLarge' ? 'novelLibraryCoverTooLarge'
          : issue === 'imagePickerUnsafePixels' ? 'novelLibraryCoverTooManyPixels' : issue));
      }
    } finally {
      if (fileReader.current === controller) fileReader.current = null;
      if (!controller.signal.aborted) setSelecting(false);
    }
  };

  const save = async (data: string | null) => {
    if (writing.current) return;
    writing.current = true;
    setSaving(true);
    setError('');
    try {
      // A write may complete even if the page closes while it is in progress.
      const result = await call('novel_library_cover', { novelId: work.novelId, cover: data });
      const confirmed = novelCoverDataUrl(result?.cover);
      if (data ? confirmed === null : result?.cover !== null) throw new Error(t('novelLibraryCoverSaveFailed'));
      if (mounted.current) onSaved(confirmed);
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause, t('novelLibraryCoverSaveFailed')));
    } finally {
      writing.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const showCurrent = !draft;
  return (
    <NovelLibraryDialog dismissOnBackdrop={false} title={formatNovelText(t('novelLibrarySettingsFor'), { title: work.title })}
      closeLabel={t('close')} busy={saving} onClose={onClose}>
      <div className="mc-modal-body">
        <div className="mc-novel-library-cover-settings">
          <div className="mc-novel-library-preview">
            <NovelCoverArt key={`${showCurrent ? 'saved' : 'preview'}-${revision}`} data={draft?.data ?? cover} onLoad={() => {
              if (draft) setDraft((pending) => pending?.data === draft.data ? { data: pending.data, decoded: true } : pending);
            }} onError={() => {
              if (draft) {
                setDraft(undefined);
                setError(t('readImageFailed'));
              } else setLoadError(t('novelLibraryCoverReadFailed'));
            }} />
            <span className="mc-meta">{t(showCurrent ? 'novelLibrarySavedCover' : 'novelLibraryCoverPreview')}</span>
          </div>
          <div className="mc-novel-library-field">
            <button type="button" className="mc-btn" disabled={saving} onClick={() => fileRef.current?.click()}>
              {t(cover || work.hasCover ? 'novelLibraryReplaceCover' : 'novelLibraryUploadCover')}
            </button>
            <input ref={fileRef} type="file" hidden accept={LOCAL_IMAGE_MIME_TYPES.join(',')} disabled={saving} onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void selectFile(file);
            }} />
            <p className="mc-meta">{t('novelLibraryCoverLimits')}</p>
            {loading || selecting || (draft && !draft.decoded) ? <p role="status" className="mc-meta">{t('novelLibraryCoverLoading')}</p> : null}
          </div>
        </div>
        {loadError ? (
          <div role="alert" className="mc-notice error mc-novel-library-card-notice">
            <span>{loadError}</span>
            <button type="button" className="mc-btn mini" disabled={saving} onClick={() => {
              setLoadError('');
              setLoading(true);
              setRevision((current) => current + 1);
            }}>{t('retry')}</button>
          </div>
        ) : null}
        {error ? <div role="alert" className="mc-notice error">{error}</div> : null}
      </div>
      <div className="mc-modal-foot">
        {(cover || work.hasCover) ? <button type="button" className="mc-btn danger" disabled={saving || loading || selecting}
          onClick={() => void save(null)}>{t('novelLibraryRemoveCover')}</button> : null}
        <div className="mc-row mc-novel-library-dialog-actions">
          <button type="button" className="mc-btn" disabled={saving} onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="mc-btn primary" disabled={!draft?.decoded || saving || loading || selecting}
            aria-busy={saving} onClick={() => { if (draft?.decoded) void save(draft.data); }}>
            {t(saving ? 'novelLibrarySavingCover' : 'novelLibrarySaveCover')}
          </button>
        </div>
      </div>
    </NovelLibraryDialog>
  );
}
