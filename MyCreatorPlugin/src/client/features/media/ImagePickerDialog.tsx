import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react';
import {
  createLocalImagePool,
  pickImageWorkCandidates,
  type ImagePickerCandidate,
  type ImagePickerRole,
  type LocalImagePool,
  type PickedImage,
} from '../../domain/image-picker.ts';
import {
  imagePreparationKey, imageProcessingIssue, LOCAL_IMAGE_MIME_TYPES,
  type ImageProcessingLimits,
} from '../../domain/image-processing.ts';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';

interface Props {
  t: (key: string) => string;
  role: ImagePickerRole;
  works: any[];
  existingUrls: string[];
  existingKeys?: string[];
  localPool?: LocalImagePool;
  imageLimits?: ImageProcessingLimits;
  allowLocal?: boolean;
  contextKey?: string;
  remaining: number;
  onConfirm: (picked: PickedImage[]) => void;
  onCancel: () => void;
  restoreFocus?: () => HTMLElement | null;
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

export function ImagePickerDialog(props: Props) {
  const [fallbackPool] = useState(createLocalImagePool);
  useEffect(() => () => fallbackPool.clear(), [fallbackPool]);
  const localPool = props.localPool ?? fallbackPool;
  return <ImagePickerContent
    key={`${props.role}:${props.contextKey || ''}:${imagePreparationKey(props.imageLimits)}`}
    {...props}
    localPool={localPool}
  />;
}

function ImagePickerContent({
  t,
  role,
  works,
  existingUrls,
  existingKeys,
  localPool,
  imageLimits,
  allowLocal = true,
  remaining,
  onConfirm,
  onCancel,
  restoreFocus,
}: Props & { localPool: LocalImagePool }) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const localCandidates = useSyncExternalStore(localPool.subscribe, localPool.list, localPool.list);
  const [errors, setErrors] = useState<Array<{ name: string; reason: string }>>([]);
  const [activeFile, setActiveFile] = useState('');
  const operation = useRef<AbortController | null>(null);
  const committed = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cancel = () => {
    operation.current?.abort();
    onCancel();
  };
  const dialogRef = useDialogFocus(true, cancel, restoreFocus);

  useEffect(() => () => operation.current?.abort(), [localPool]);

  const title = t(TITLE_KEYS[role]);
  const confirmLabel = t(CONFIRM_KEYS[role]);
  const workCandidates = useMemo(() => pickImageWorkCandidates(works), [works]);
  const candidateByKey = useMemo(() => {
    const map = new Map<string, ImagePickerCandidate>();
    for (const candidate of workCandidates) map.set(candidate.key, candidate);
    for (const candidate of localCandidates) map.set(candidate.key, candidate);
    return map;
  }, [workCandidates, localCandidates]);
  const existingUrlSet = useMemo(() => new Set(existingUrls), [existingUrls]);
  const existingKeySet = useMemo(() => new Set(existingKeys), [existingKeys]);
  const alreadyAdded = (candidate: ImagePickerCandidate) => (
    existingKeySet.has(candidate.key) || existingUrlSet.has(candidate.url)
  );
  const unsupported = (candidate: ImagePickerCandidate) => !allowLocal && (
    candidate.source === 'local' || !/^https?:\/\//i.test(candidate.url)
  );
  const referenceLimit = Math.max(0, remaining);
  const picked = selectedKeys
    .map((key) => candidateByKey.get(key))
    .filter((candidate): candidate is ImagePickerCandidate => Boolean(candidate && !alreadyAdded(candidate) && !unsupported(candidate)))
    .slice(0, role === 'reference' ? referenceLimit : 1);
  const pickedNow = useRef(picked);
  pickedNow.current = picked;
  const confirmNow = useRef(onConfirm);
  confirmNow.current = onConfirm;
  const selectedLabel = t('imagePickerSelectedCount').replace('{count}', String(picked.length));
  const remainingLabel = role === 'reference'
    ? t('imagePickerRemaining').replace('{count}', String(Math.max(0, referenceLimit - picked.length)))
    : '';

  const toggleCandidate = (candidate: ImagePickerCandidate) => {
    if (operation.current || alreadyAdded(candidate) || unsupported(candidate)) return;
    setSelectedKeys((prev) => {
      const active = prev.filter((key) => {
        const item = candidateByKey.get(key);
        return item && !alreadyAdded(item) && !unsupported(item);
      }).slice(0, role === 'reference' ? referenceLimit : 1);
      if (active.includes(candidate.key)) return active.filter((key) => key !== candidate.key);
      if (role !== 'reference') return [candidate.key];
      if (active.length >= referenceLimit) return active;
      return [...active, candidate.key];
    });
  };

  const addLocalFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!allowLocal || operation.current || files.length === 0) return;
    const current = new AbortController();
    operation.current = current;
    setErrors([]);
    const selectedFiles = role === 'reference' ? files : files.slice(0, 1);
    try {
      for (const file of selectedFiles) {
        if (current.signal.aborted) return;
        setActiveFile(file.name || t('imagePickerLocalBadge'));
        try {
          await localPool.importFile(file, imageLimits, current.signal);
        } catch (cause) {
          if (current.signal.aborted || (cause instanceof Error && cause.name === 'AbortError')) return;
          setErrors((rows) => [...rows, { name: file.name, reason: imageProcessingIssue(cause) }]);
        }
      }
    } finally {
      if (operation.current === current) operation.current = null;
      if (!current.signal.aborted) setActiveFile('');
    }
  };

  const confirm = async () => {
    if (operation.current || committed.current || picked.length === 0) return;
    const current = new AbortController();
    operation.current = current;
    setErrors([]);
    const rejected: Array<{ name: string; reason: string }> = [];
    try {
      for (const candidate of picked) {
        if (current.signal.aborted) return;
        if (candidate.source !== 'local') continue;
        setActiveFile(candidate.name);
        try {
          await localPool.prepare(candidate.key, imageLimits, current.signal);
        } catch (cause) {
          if (current.signal.aborted || (cause instanceof Error && cause.name === 'AbortError')) return;
          rejected.push({ name: candidate.name, reason: imageProcessingIssue(cause) });
        }
      }
      if (current.signal.aborted) return;
      if (rejected.length > 0) {
        setErrors(rejected);
        return;
      }
      // 名额、候选或已添加状态在压缩期间变化时不静默改写本次勾选。
      if (picked.length !== pickedNow.current.length || picked.some((row, index) => row !== pickedNow.current[index])) return;
      committed.current = true;
      confirmNow.current(picked.map(({ key, source, url, name }) => ({ key, source, url, name })));
    } finally {
      if (operation.current === current) operation.current = null;
      if (!current.signal.aborted) setActiveFile('');
    }
  };

  const renderCard = (candidate: ImagePickerCandidate) => {
    const order = picked.findIndex((item) => item.key === candidate.key);
    const isSelected = order >= 0;
    const isAlreadyAdded = alreadyAdded(candidate);
    const limitReached = role === 'reference' && !isSelected && picked.length >= referenceLimit;
    const isUnsupported = unsupported(candidate);
    const disabled = Boolean(activeFile) || isAlreadyAdded || limitReached || isUnsupported;
    const compressed = candidate.source === 'local' && localPool.getPrepared(candidate.key, imageLimits)?.compressed;
    const stateLabel = isAlreadyAdded
      ? t('imagePickerAlreadyAdded')
      : isUnsupported ? t('imagePickerPublicOnly') : limitReached
        ? t('imagePickerLimitReached')
        : compressed ? t('imagePickerCompressed') : '';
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
        if (event.target === event.currentTarget) cancel();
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
          <button type="button" className="mc-btn" onClick={cancel}>{t('close')}</button>
        </div>
        <div className="mc-modal-body">
          {activeFile ? <div className="mc-notice" role="status">{t('imagePickerProcessing')} · {activeFile} <progress aria-label={t('imagePickerProcessing')} /></div> : null}
          {errors.length ? <div className="mc-notice error" role="alert">
            {errors.map(({ name, reason }, index) => <div key={index}>{name ? `${name} · ` : ''}{t(reason)}</div>)}
          </div> : null}
          <section className="mc-image-picker-section" aria-label={t('imagePickerWorksSection')}>
            <div className="mc-image-picker-toolbar">
              <strong>{t('imagePickerWorksSection')}</strong>
              <button
                type="button"
                className="mc-btn mc-image-picker-local-add"
                disabled={!allowLocal || Boolean(activeFile)}
                onClick={() => fileInputRef.current?.click()}
              >
                + {t('imagePickerLocalAdd')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={LOCAL_IMAGE_MIME_TYPES.join(',')}
                hidden
                multiple={role === 'reference'}
                onChange={(event) => void addLocalFiles(event)}
              />
            </div>
            {!allowLocal ? <div className="mc-meta">{t('imagePickerPublicOnly')}</div> : null}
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
            <button type="button" className="mc-btn" onClick={cancel}>{t('cancel')}</button>
            <button
              type="button"
              className="mc-btn primary mc-image-picker-confirm"
              disabled={picked.length === 0 || Boolean(activeFile)}
              onClick={() => void confirm()}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
