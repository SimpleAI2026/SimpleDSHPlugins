import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  createLocalImageCandidate,
  imageUploadIssue,
  pickImageWorkCandidates,
  readImageFileAsDataUrl,
  type ImagePickerCandidate,
  type ImagePickerRole,
  type PickedImage,
} from '../../domain/image-picker.ts';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';

interface Props {
  t: (key: string) => string;
  role: ImagePickerRole;
  works: any[];
  existingUrls: string[];
  remaining: number;
  onConfirm: (picked: PickedImage[]) => void;
  onCancel: () => void;
}

const TITLE_KEYS: Record<ImagePickerRole, string> = {
  reference: 'imagePickerTitleReference',
  first: 'imagePickerTitleFirst',
  last: 'imagePickerTitleLast',
};

const CONFIRM_KEYS: Record<ImagePickerRole, string> = {
  reference: 'imagePickerConfirmReference',
  first: 'imagePickerConfirmFirst',
  last: 'imagePickerConfirmLast',
};

export function ImagePickerDialog({
  t,
  role,
  works,
  existingUrls,
  remaining,
  onConfirm,
  onCancel,
}: Props) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [localCandidates, setLocalCandidates] = useState<ImagePickerCandidate[]>([]);
  const [error, setError] = useState('');
  const localOrdinal = useRef(0);
  const submitted = useRef(false);
  const alive = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogFocus(true, onCancel);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const title = t(TITLE_KEYS[role]);
  const confirmLabel = t(CONFIRM_KEYS[role]);
  const workCandidates = useMemo(() => pickImageWorkCandidates(works), [works]);
  const candidateByKey = useMemo(() => {
    const map = new Map<string, ImagePickerCandidate>();
    for (const candidate of workCandidates) map.set(candidate.key, candidate);
    for (const candidate of localCandidates) map.set(candidate.key, candidate);
    return map;
  }, [workCandidates, localCandidates]);
  const existingSet = useMemo(() => new Set(existingUrls), [existingUrls]);
  const picked = selectedKeys
    .map((key) => candidateByKey.get(key))
    .filter((candidate): candidate is ImagePickerCandidate => Boolean(candidate));
  const referenceLimit = Math.max(0, remaining);
  const selectedLabel = t('imagePickerSelectedCount').replace('{count}', String(picked.length));
  const remainingLabel = role === 'reference'
    ? t('imagePickerRemaining').replace('{count}', String(Math.max(0, referenceLimit - picked.length)))
    : '';

  const toggleCandidate = (candidate: ImagePickerCandidate) => {
    if (existingSet.has(candidate.url)) return;
    setSelectedKeys((prev) => {
      const active = prev.filter((key) => candidateByKey.has(key));
      if (active.includes(candidate.key)) return active.filter((key) => key !== candidate.key);
      if (role !== 'reference') return [candidate.key];
      if (active.length >= referenceLimit) return active;
      return [...active, candidate.key];
    });
  };

  const addLocalFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;
    const accepted: ImagePickerCandidate[] = [];
    const errors: string[] = [];
    const selectedFiles = role === 'reference' ? files : files.slice(0, 1);
    for (const file of selectedFiles) {
      const issue = imageUploadIssue(file);
      if (issue) {
        errors.push(t(issue));
        continue;
      }
      try {
        const url = await readImageFileAsDataUrl(file);
        if (!alive.current) return;
        localOrdinal.current += 1;
        accepted.push(createLocalImageCandidate(file, url, localOrdinal.current));
      } catch {
        errors.push(t('readImageFailed'));
      }
    }
    if (!alive.current) return;
    if (accepted.length > 0) {
      setLocalCandidates((prev) => [...prev, ...accepted]);
    }
    setError(Array.from(new Set(errors)).join(' · '));
  };

  const confirm = () => {
    if (submitted.current || picked.length === 0) return;
    submitted.current = true;
    onConfirm(picked.map(({ url, name }) => ({ url, name })));
  };

  const renderCard = (candidate: ImagePickerCandidate) => {
    const isSelected = selectedKeys.includes(candidate.key);
    const order = selectedKeys.indexOf(candidate.key);
    const alreadyAdded = existingSet.has(candidate.url);
    const limitReached = role === 'reference' && !isSelected && picked.length >= referenceLimit;
    const disabled = alreadyAdded || limitReached;
    const stateLabel = alreadyAdded
      ? t('imagePickerAlreadyAdded')
      : limitReached
        ? t('imagePickerLimitReached')
        : '';
    const prompt = candidate.source === 'work'
      ? (candidate.prompt || t('imagePickerNoPrompt'))
      : candidate.name;
    const sourceLabel = candidate.source === 'work'
      ? (candidate.model || '-')
      : t('imagePickerLocalBadge');

    return (
      <button
        key={candidate.key}
        type="button"
        className={`mc-image-picker-card${isSelected ? ' selected' : ''}`}
        data-candidate-key={candidate.key}
        data-source={candidate.source}
        aria-pressed={isSelected}
        disabled={disabled}
        title={candidate.prompt || candidate.name}
        onClick={() => toggleCandidate(candidate)}
      >
        <span className="mc-image-picker-thumb">
          <img src={candidate.url} alt="" loading="lazy" />
        </span>
        <span className="mc-image-picker-card-body">
          <span className="mc-image-picker-prompt">{prompt}</span>
          <span className="mc-image-picker-meta">
            <span className="mc-image-picker-model">{sourceLabel}</span>
            {stateLabel ? <span className="mc-image-picker-state">{stateLabel}</span> : null}
          </span>
        </span>
        {isSelected ? <span className="mc-image-picker-order" aria-hidden="true">{order + 1}</span> : null}
      </button>
    );
  };

  return (
    <div
      className="mc-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className="mc-modal mc-image-picker"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="mc-modal-head">
          <div className="mc-image-picker-head">
            <span>{title}</span>
            <span className="mc-image-picker-hint">{t('imagePickerHint')}</span>
          </div>
          <button type="button" className="mc-btn" onClick={onCancel}>{t('close')}</button>
        </div>
        <div className="mc-modal-body">
          {error ? <div className="mc-notice error" role="alert">{error}</div> : null}
          <section className="mc-image-picker-section" aria-label={t('imagePickerWorksSection')}>
            <div className="mc-image-picker-toolbar">
              <strong>{t('imagePickerWorksSection')}</strong>
              <button
                type="button"
                className="mc-btn mc-image-picker-local-add"
                onClick={() => fileInputRef.current?.click()}
              >
                + {t('imagePickerLocalAdd')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                hidden
                multiple={role === 'reference'}
                onChange={(event) => void addLocalFiles(event)}
              />
            </div>
            {workCandidates.length === 0 ? (
              <div className="mc-image-picker-empty">{t('imagePickerEmptyWorks')}</div>
            ) : (
              <div className="mc-image-picker-grid">
                {workCandidates.map(renderCard)}
              </div>
            )}
          </section>
          {localCandidates.length > 0 ? (
            <section className="mc-image-picker-section" aria-label={t('imagePickerLocalSection')}>
              <div className="mc-image-picker-toolbar">
                <strong>{t('imagePickerLocalSection')}</strong>
              </div>
              <div className="mc-image-picker-grid">
                {localCandidates.map(renderCard)}
              </div>
            </section>
          ) : null}
        </div>
        <div className="mc-modal-foot">
          <span className="mc-meta mc-image-picker-count" aria-live="polite">
            {selectedLabel}{remainingLabel ? ` · ${remainingLabel}` : ''}
          </span>
          <div className="mc-row">
            <button type="button" className="mc-btn" onClick={onCancel}>{t('cancel')}</button>
            <button
              type="button"
              className="mc-btn primary mc-image-picker-confirm"
              disabled={picked.length === 0}
              onClick={confirm}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
