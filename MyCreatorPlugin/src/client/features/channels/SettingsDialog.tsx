import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Appearance } from '../../storage/works-storage.ts';
import type { ModeVisibility } from '../../types.ts';
import { JimengSelect, type SelectOption } from '../../ui/JimengSelect.tsx';

const KEY_MASK = '********';
type ProbeStatus = 'idle' | 'probing' | 'success' | 'error' | 'unsupported';

interface Props {
  t: (key: string) => string;
  state: any;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  appearance: Appearance;
  onAppearanceChange: (next: Appearance) => void;
  modeVisibility: ModeVisibility;
  onModeVisibilityChange: (next: ModeVisibility) => void;
  onClose: () => void;
  onUpdated: (nextState: any) => Promise<void>;
}

const FALLBACK_PRESET = {
  id: 'minimax',
  provider: 'minimax',
  name: 'MiniMax Global',
  baseUrl: 'https://api.minimax.io',
  docsUrl: 'https://platform.minimax.io/docs',
  imageModel: 'image-01',
  videoModel: 'MiniMax-Hailuo-2.3',
  models: [
    { id: 'image-01', type: 'image' },
    { id: 'image-01-live', type: 'image' },
    { id: 'MiniMax-Hailuo-2.3', type: 'video' },
  ],
};

const APPEARANCE_OPTIONS = (t: (key: string) => string): SelectOption[] => [
  { value: 'auto', label: t('appearanceAuto') },
  { value: 'light', label: t('appearanceLight') },
  { value: 'dark', label: t('appearanceDark') },
];

function driverForPreset(preset: any): string {
  return preset.provider === 'openai' || preset.provider === 'siliconflow' ? 'openai-images' : preset.id;
}

function initialPresetId(channels: any[], presets: any[]): string {
  const active = channels.find((ch) => ch.enabled && ch.configured)
    || channels.find((ch) => ch.enabled)
    || channels[0];
  const exact = presets.find((preset) => preset.id === active?.id);
  if (exact) return exact.id;
  if (String(active?.baseUrl || '').includes('minimaxi.com') && presets.some((preset) => preset.id === 'minimax-cn')) return 'minimax-cn';
  const byEndpoint = presets.find((preset) => preset.baseUrl === active?.baseUrl);
  return byEndpoint?.id || presets[0]?.id || 'minimax';
}

function initialModel(presets: any[], presetId: string, saved: unknown, kind: 'image' | 'video'): string {
  const preset = presets.find((item) => item.id === presetId) || presets[0];
  const value = typeof saved === 'string' ? saved : '';
  return preset.models.some((model: any) => model.type === kind && model.id === value)
    ? value
    : kind === 'image' ? preset.imageModel : preset.videoModel;
}

export function SettingsDialog({ t, state, call, appearance, onAppearanceChange, modeVisibility, onModeVisibilityChange, onClose, onUpdated }: Props) {
  const existing = Array.isArray(state?.channels) ? state.channels : [];
  const presets = Array.isArray(state?.providerPresets) && state.providerPresets.length > 0
    ? state.providerPresets
    : [FALLBACK_PRESET];
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const initialId = initialPresetId(existing, presets);
  const [presetId, setPresetId] = useState<string>(initialId);
  const [apiKey, setApiKey] = useState('');
  const [configured, setConfigured] = useState(() => Boolean(existing.find((ch: any) => ch.id === initialId)?.configured));
  const [imageModel, setImageModel] = useState(() => initialModel(presets, initialId, state?.imageModel, 'image'));
  const [videoModel, setVideoModel] = useState(() => initialModel(presets, initialId, state?.videoModel, 'video'));
  const [busy, setBusy] = useState(false);
  const [probeStatus, setProbeStatus] = useState<ProbeStatus>('idle');
  const [probeMessage, setProbeMessage] = useState('');
  const probeGeneration = useRef(0);
  const probeController = useRef<AbortController | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const titleId = 'mc-settings-title';
  const preset = presets.find((item: any) => item.id === presetId) || presets[0];
  const presetOptions: SelectOption[] = presets.map((item: any) => ({
    value: item.id,
    label: item.name,
    description: item.videoModel ? t('presetSupportsImageVideo') : t('presetSupportsImage'),
  }));
  const modelOptions = (kind: 'image' | 'video'): SelectOption[] => preset.models
    .filter((model: any) => model.type === kind)
    .map((model: any) => ({
      value: model.id,
      label: model.id,
      description: model.requiresAdvancedInput ? t('providerAdvancedInput') : undefined,
    }));
  const imageOptions = modelOptions('image');
  const videoOptions = modelOptions('video');
  const legacyMote = existing.find((channel: any) => channel.driver === 'mote');

  const invalidateProbe = () => {
    probeGeneration.current += 1;
    probeController.current?.abort();
    probeController.current = null;
    setProbeStatus('idle');
    setProbeMessage('');
  };
  const handleClose = () => {
    invalidateProbe();
    onClose();
  };

  useEffect(() => () => {
    probeGeneration.current += 1;
    probeController.current?.abort();
    probeController.current = null;
  }, []);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (dialog.querySelector('.mc-select-trigger[aria-expanded="true"]')) return;
        e.preventDefault();
        handleClose();
      } else if (e.key === 'Tab') {
        const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]'))
          .filter((el) => el.tabIndex >= 0 && !el.hidden);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (!first || !last || active === dialog || !dialog.contains(active) || active === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last ?? dialog : first ?? dialog).focus();
        }
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const dialog = dialogRef.current;
      const target = e.target;
      if (!dialog || !(target instanceof Node)) return;
      if (target instanceof HTMLElement && target.closest('.mc-popover')) return;
      if (!dialog.contains(target)) dialog.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    const timer = window.setTimeout(() => {
      const dialog = dialogRef.current;
      if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
    }, 0);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      window.clearTimeout(timer);
      restoreFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  const selectPreset = (next: string) => {
    invalidateProbe();
    const nextPreset = presets.find((item: any) => item.id === next) || presets[0];
    setPresetId(nextPreset.id);
    setImageModel(nextPreset.imageModel);
    setVideoModel(nextPreset.videoModel);
    setApiKey('');
    setConfigured(Boolean(existing.find((ch: any) => ch.id === nextPreset.id)?.configured));
    setMessage('');
    setError('');
  };

  const handleProbe = async () => {
    const nextKey = apiKey.trim();
    if (busy || probeController.current || probeStatus === 'probing' || (!configured && !nextKey)) return;
    const generation = ++probeGeneration.current;
    const controller = new AbortController();
    probeController.current = controller;
    setProbeStatus('probing');
    setProbeMessage('');
    setMessage('');
    setError('');
    try {
      const result = await call('probe', {
        channelId: preset.id,
        driver: driverForPreset(preset),
        baseUrl: preset.baseUrl,
        ...(nextKey ? { apiKey: nextKey } : {}),
      }, controller.signal);
      if (generation !== probeGeneration.current) return;
      const models = Array.isArray(result?.models) ? result.models : [];
      setProbeStatus('success');
      setProbeMessage(models.length > 0
        ? t('probeSuccessWithCount').replace('{count}', String(models.length))
        : t('probeSuccess'));
    } catch (err: any) {
      if (generation !== probeGeneration.current) return;
      const unsupported = err?.code === 'probe_unsupported';
      setProbeStatus(unsupported ? 'unsupported' : 'error');
      setProbeMessage(unsupported ? t('probeUnsupported') : `${t('probeFailed')}: ${err?.message || t('hostStateFailed')}`);
    } finally {
      if (generation === probeGeneration.current) probeController.current = null;
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || probeController.current || probeStatus === 'probing') return;
    if (!configured && !apiKey.trim()) {
      setError(t('channelApiKeyRequired'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const presetIds = new Set<string>(presets.map((item: any) => item.id));
      const channels = [
        ...presets.map((item: any) => ({
          id: item.id,
          name: item.name,
          driver: driverForPreset(item),
          baseUrl: item.baseUrl,
          apiKey: item.id === preset.id ? apiKey.trim() : '',
          models: [...new Set(item.models.map((model: any) => model.id))],
          enabled: item.id === preset.id,
        })),
        ...existing
          .filter((ch: any) => !presetIds.has(String(ch?.id || '')))
          .map((ch: any) => ({
            id: String(ch.id || ''),
            name: String(ch.name || ch.id || ''),
            driver: String(ch.driver || 'minimax'),
            baseUrl: String(ch.baseUrl || ''),
            apiKey: '',
            models: Array.isArray(ch.models) ? ch.models : [],
            enabled: false,
          })),
      ];
      const saved = await call('config', {
        patch: {
          channels,
          imageModel,
          videoModel: videoOptions.length > 0 ? videoModel : '',
          imageChannelId: preset.id,
          videoChannelId: videoOptions.length > 0 ? preset.id : '',
        },
      });
      await onUpdated(saved);
      setConfigured(true);
      setApiKey('');
      invalidateProbe();
      setMessage(t('saveSuccess'));
    } catch (err: any) {
      setError(err?.message || t('saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mc-modal-backdrop" role="presentation">
      <div
        className="mc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="mc-modal-head">
          <span id={titleId}>{t('settingsTitle')}</span>
          <button type="button" className="mc-btn" onClick={handleClose}>{t('close')}</button>
        </div>
        <form className="mc-modal-body" onSubmit={handleSubmit}>
          <div className="mc-hint">{t('channelSettingsDesc')}</div>

          {error ? <div className="mc-notice error">{error}</div> : null}
          {message ? <div className="mc-notice info">{message}</div> : null}

          <fieldset className="mc-fieldset">
            <legend>{t('appearanceTitle')}</legend>
            <JimengSelect
              value={appearance}
              options={APPEARANCE_OPTIONS(t)}
              width={200}
              onChange={(next) => onAppearanceChange(next as Appearance)}
              ariaLabel={t('appearanceTitle')}
            />
            <label className="mc-toggle-row">
              <input
                type="checkbox"
                checked={modeVisibility.game}
                onChange={(event) => onModeVisibilityChange({ ...modeVisibility, game: event.target.checked })}
                aria-label={t('appearanceShowGame')}
              />
              <span>{t('appearanceShowGame')}</span>
            </label>
            <label className="mc-toggle-row">
              <input
                type="checkbox"
                checked={modeVisibility.novel}
                onChange={(event) => onModeVisibilityChange({ ...modeVisibility, novel: event.target.checked })}
                aria-label={t('appearanceShowNovel')}
              />
              <span>{t('appearanceShowNovel')}</span>
            </label>
          </fieldset>

          <fieldset className="mc-fieldset mc-channel-card">
            <legend>{t('presetTitle')}</legend>
            <div className="mc-field-stack">
              <label>{t('channelPresetLabel')}</label>
              <div className="mc-row">
                <JimengSelect
                  value={preset.id}
                  options={presetOptions}
                  width={320}
                  onChange={selectPreset}
                  ariaLabel={t('channelPresetLabel')}
                />
                <a className="mc-doc-link" href={preset.docsUrl} target="_blank" rel="noopener noreferrer" aria-label={t('viewProviderDocs')}>
                  {t('viewProviderDocs')}
                </a>
              </div>
            </div>
            <div className="mc-field-stack">
              <label htmlFor="mc-channel-api-key">{t('channelApiKeyLabel')}</label>
              <div className="mc-row mc-key-row">
                <input
                  id="mc-channel-api-key"
                  className="mc-input tall wide"
                  type="password"
                  value={apiKey}
                  onChange={(e) => {
                    invalidateProbe();
                    setApiKey(e.target.value);
                  }}
                  placeholder={configured && apiKey === '' ? KEY_MASK : t('channelApiKeyInput')}
                  aria-describedby={configured ? 'mc-channel-api-key-hint' : undefined}
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="mc-btn mc-probe-button"
                  onClick={handleProbe}
                  disabled={busy || probeStatus === 'probing' || (!configured && !apiKey.trim())}
                >
                  {probeStatus === 'probing' ? t('testingConnection') : t('testConnection')}
                </button>
                <span className="mc-status-pill">
                  <span className={`mc-dot ${configured ? 'ok' : 'bad'}`} />
                  {configured ? t('channelConfigured') : t('channelNotConfigured')}
                </span>
              </div>
              {probeMessage ? <div className={`mc-hint mc-probe-result ${probeStatus}`} role="status" aria-live="polite">{probeMessage}</div> : null}
              {configured ? <div id="mc-channel-api-key-hint" className="mc-hint">{t('channelApiKeyKeep')}</div> : null}
            </div>
            {legacyMote ? <div className="mc-meta">{t('legacyMoteChannel')}</div> : null}
          </fieldset>

          <fieldset className="mc-fieldset">
            <legend>{t('defaultModelsTitle')}</legend>
            <div className="mc-default-models">
              <div className="mc-field-stack">
                <label>{t('defaultImageModel')}</label>
                <JimengSelect
                  value={imageModel}
                  options={imageOptions}
                  width={320}
                  onChange={setImageModel}
                  ariaLabel={t('defaultImageModel')}
                />
              </div>
              <div className="mc-field-stack">
                <label>{t('defaultVideoModel')}</label>
                <JimengSelect
                  value={videoOptions.length > 0 ? videoModel : ''}
                  options={videoOptions}
                  width={320}
                  onChange={setVideoModel}
                  ariaLabel={t('defaultVideoModel')}
                  placeholder={t('presetVideoUnsupported')}
                  disabled={videoOptions.length === 0}
                />
              </div>
            </div>
            {preset.id === 'baidu' ? <div className="mc-meta">{t('providerAdvancedInput')}</div> : null}
            <div className="mc-meta">{t('defaultModelsHint')}</div>
          </fieldset>

          <div className="mc-modal-foot">
            <span className="mc-meta">
              {state?.canEditConfig ? t('configStorageProfile') : t('configStorageHint')}
            </span>
            <div className="mc-row">
              <button type="button" className="mc-btn" onClick={handleClose}>{t('cancel')}</button>
              <button type="submit" className="mc-btn primary" disabled={busy || probeStatus === 'probing' || (!configured && !apiKey.trim())}>{t('save')}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
