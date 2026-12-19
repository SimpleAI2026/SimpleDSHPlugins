import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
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

function modelsForPreset(preset: any, kind: 'image' | 'video'): any[] {
  return Array.isArray(preset?.models)
    ? preset.models.filter((model: any) => model?.type === kind)
    : [];
}

function effectivePresetModel(preset: any, kind: 'image' | 'video', candidate: unknown): string {
  const models = modelsForPreset(preset, kind);
  if (models.length === 0) return '';
  const requested = typeof candidate === 'string' ? candidate : '';
  if (requested && models.some((model: any) => model.id === requested)) return requested;
  const fallback = kind === 'image' ? preset?.imageModel : preset?.videoModel;
  if (typeof fallback === 'string' && models.some((model: any) => model.id === fallback)) return fallback;
  return models[0]?.id || '';
}

function defaultModelForPreset(preset: any, kind: 'image' | 'video', state: any): string {
  if (!preset) return '';
  const models = modelsForPreset(preset, kind);
  if (models.length === 0) return '';
  const savedChannel = kind === 'image' ? state?.imageChannelId : state?.videoChannelId;
  const savedModel = kind === 'image' ? state?.imageModel : state?.videoModel;
  if (savedChannel === preset.id && typeof savedModel === 'string'
    && models.some((model: any) => model.id === savedModel)) {
    return savedModel;
  }
  return effectivePresetModel(preset, kind, kind === 'image' ? preset.imageModel : preset.videoModel);
}

function chooseDefaultPresetId(verifiedPresets: any[], state: any, servicePresetId: string): string {
  const verifiedIds = new Set(verifiedPresets.map((item: any) => String(item.id)));
  const imageChannel = typeof state?.imageChannelId === 'string' ? state.imageChannelId : '';
  if (imageChannel && verifiedIds.has(imageChannel)) return imageChannel;
  const videoChannel = typeof state?.videoChannelId === 'string' ? state.videoChannelId : '';
  if (videoChannel && verifiedIds.has(videoChannel)) return videoChannel;
  if (servicePresetId && verifiedIds.has(servicePresetId)) return servicePresetId;
  return verifiedPresets[0] ? String(verifiedPresets[0].id) : '';
}

export function SettingsDialog({ t, state, call, appearance, onAppearanceChange, modeVisibility, onModeVisibilityChange, onClose, onUpdated }: Props) {
  const existing = Array.isArray(state?.channels) ? state.channels : [];
  const presets = Array.isArray(state?.providerPresets) && state.providerPresets.length > 0
    ? state.providerPresets
    : [FALLBACK_PRESET];
  const channelById = new Map<string, any>(existing.map((channel: any) => [String(channel.id), channel]));
  const dialogRef = useRef<HTMLDivElement>(null);
  const apiKeyInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const initialId = initialPresetId(existing, presets);
  const initialVerifiedPresets = presets.filter((item: any) => channelById.get(String(item.id))?.verified === true);
  const initialDefaultId = chooseDefaultPresetId(initialVerifiedPresets, state, initialId);
  const initialDefaultPreset = presets.find((item: any) => item.id === initialDefaultId) || null;
  const [presetId, setPresetId] = useState<string>(initialId);
  const [defaultPresetId, setDefaultPresetId] = useState<string>(initialDefaultId);
  const [verifiedSession, setVerifiedSession] = useState<string[]>([]);
  const [apiKey, setApiKey] = useState('');
  const [configured, setConfigured] = useState(() => Boolean(existing.find((ch: any) => ch.id === initialId)?.configured));
  const [imageModel, setImageModel] = useState(() => defaultModelForPreset(initialDefaultPreset, 'image', state));
  const [videoModel, setVideoModel] = useState(() => defaultModelForPreset(initialDefaultPreset, 'video', state));
  const [busy, setBusy] = useState(false);
  const [probeStatus, setProbeStatus] = useState<ProbeStatus>('idle');
  const [probeMessage, setProbeMessage] = useState('');
  const probeGeneration = useRef(0);
  const probeController = useRef<AbortController | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const titleId = 'mc-settings-title';
  const verifiedPresets = presets.filter((item: any) => {
    const channel = channelById.get(String(item.id));
    return channel?.verified === true || verifiedSession.includes(String(item.id));
  });
  const activeDefaultPreset = verifiedPresets.find((item: any) => item.id === defaultPresetId)
    || verifiedPresets[0]
    || null;
  const preset = presets.find((item: any) => item.id === presetId) || presets[0];
  const presetOptions: SelectOption[] = presets.map((item: any) => ({
    value: item.id,
    label: item.name,
    description: item.videoModel ? t('presetSupportsImageVideo') : t('presetSupportsImage'),
  }));
  const modelOptionsFor = (kind: 'image' | 'video', targetPreset: any): SelectOption[] => modelsForPreset(targetPreset, kind)
    .map((model: any) => ({
      value: model.id,
      label: model.id,
      description: model.requiresAdvancedInput ? t('providerAdvancedInput') : undefined,
    }));
  const imageOptions = modelOptionsFor('image', activeDefaultPreset);
  const videoOptions = modelOptionsFor('video', activeDefaultPreset);
  const verifiedPresetKey = verifiedPresets.map((item: any) => String(item.id)).join('|');
  const legacyMote = existing.find((channel: any) => channel.driver === 'mote');

  const invalidateProbe = (options: { keepVerification?: boolean } = {}) => {
    probeGeneration.current += 1;
    probeController.current?.abort();
    probeController.current = null;
    setProbeStatus('idle');
    setProbeMessage('');
    if (!options.keepVerification) setVerifiedSession([]);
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

  useEffect(() => {
    if (verifiedPresets.length === 0) {
      if (defaultPresetId !== '') setDefaultPresetId('');
      return;
    }
    if (verifiedPresets.some((item: any) => item.id === defaultPresetId)) return;
    const nextId = chooseDefaultPresetId(verifiedPresets, state, presetId);
    const nextPreset = presets.find((item: any) => item.id === nextId);
    setDefaultPresetId(nextId);
    if (nextPreset) {
      setImageModel(defaultModelForPreset(nextPreset, 'image', state));
      setVideoModel(defaultModelForPreset(nextPreset, 'video', state));
    }
  }, [verifiedPresetKey, defaultPresetId, presetId, state?.imageChannelId, state?.videoChannelId]);

  const selectPreset = (next: string) => {
    invalidateProbe();
    const nextPreset = presets.find((item: any) => item.id === next) || presets[0];
    setPresetId(nextPreset.id);
    setApiKey('');
    setConfigured(Boolean(existing.find((ch: any) => ch.id === nextPreset.id)?.configured));
    setMessage('');
    setError('');
  };

  const activateDefaultPreset = (nextId: string, focus = false) => {
    const nextPreset = presets.find((item: any) => item.id === nextId);
    if (!nextPreset) return;
    const isSame = activeDefaultPreset?.id === nextPreset.id;
    setDefaultPresetId(nextPreset.id);
    if (!isSame) {
      setImageModel(defaultModelForPreset(nextPreset, 'image', state));
      setVideoModel(defaultModelForPreset(nextPreset, 'video', state));
    }
    if (focus) tabRefs.current[nextPreset.id]?.focus({ preventScroll: true });
  };

  const handleDefaultTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, id: string) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    if (verifiedPresets.length === 0) return;
    const ids = verifiedPresets.map((item: any) => String(item.id));
    const currentIndex = ids.indexOf(id);
    if (currentIndex < 0) return;
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % ids.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = ids.length - 1;
    event.preventDefault();
    activateDefaultPreset(ids[nextIndex], true);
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
        baseUrl: channelById.get(String(preset.id))?.baseUrl || preset.baseUrl,
        ...(nextKey ? { apiKey: nextKey } : {}),
      }, controller.signal);
      if (generation !== probeGeneration.current) return;
      const models = Array.isArray(result?.models) ? result.models : [];
      setProbeStatus('success');
      setProbeMessage(models.length > 0
        ? t('probeSuccessWithCount').replace('{count}', String(models.length))
        : t('probeSuccess'));
      setVerifiedSession((previous) => previous.includes(String(preset.id))
        ? previous
        : [...previous, String(preset.id)]);
      if (Array.isArray(result?.channels)) {
        void onUpdated({ ...state, channels: result.channels }).catch(() => {});
      }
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
      const defaultProvider = activeDefaultPreset || preset;
      const usingSelectedDefaults = Boolean(activeDefaultPreset);
      const savedImageModel = effectivePresetModel(
        defaultProvider,
        'image',
        usingSelectedDefaults ? imageModel : defaultProvider.imageModel,
      );
      const savedVideoModel = effectivePresetModel(
        defaultProvider,
        'video',
        usingSelectedDefaults ? videoModel : defaultProvider.videoModel,
      );
      const verifiedChannels = Array.from(new Set([
        ...existing
          .filter((channel: any) => channel?.verified === true)
          .map((channel: any) => String(channel.id)),
        ...verifiedSession,
      ]));
      const channels = [
        ...presets.map((item: any) => {
          const existingChannel = existing.find((channel: any) => channel.id === item.id);
          const driver = driverForPreset(item);
          const hasInputKey = item.id === preset.id && apiKey.trim() !== '';
          return {
            id: item.id,
            name: item.name,
            driver,
            baseUrl: existingChannel?.driver === driver && existingChannel.baseUrl ? existingChannel.baseUrl : item.baseUrl,
            apiKey: item.id === preset.id ? apiKey.trim() : '',
            models: [...new Set(item.models.map((model: any) => model.id))],
            enabled: Boolean(existingChannel?.configured) || hasInputKey,
          };
        }),
        ...existing
          .filter((ch: any) => !presetIds.has(String(ch?.id || '')))
          .map((ch: any) => ({
            id: String(ch.id || ''),
            name: String(ch.name || ch.id || ''),
            driver: String(ch.driver || 'minimax'),
            baseUrl: String(ch.baseUrl || ''),
            apiKey: '',
            models: Array.isArray(ch.models) ? ch.models : [],
            enabled: ch.enabled !== false,
          })),
      ];
      const saved = await call('config', {
        patch: {
          channels,
          imageModel: savedImageModel,
          videoModel: savedVideoModel,
          imageChannelId: savedImageModel ? defaultProvider.id : '',
          videoChannelId: savedVideoModel ? defaultProvider.id : '',
          verifiedChannels,
        },
      });
      await onUpdated(saved);
      setConfigured(true);
      setApiKey('');
      invalidateProbe({ keepVerification: true });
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
              <span className="mc-toggle-check" aria-hidden="true" />
              <span>{t('appearanceShowGame')}</span>
            </label>
            <label className="mc-toggle-row">
              <input
                type="checkbox"
                checked={modeVisibility.novel}
                onChange={(event) => onModeVisibilityChange({ ...modeVisibility, novel: event.target.checked })}
                aria-label={t('appearanceShowNovel')}
              />
              <span className="mc-toggle-check" aria-hidden="true" />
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
                  ref={apiKeyInputRef}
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
            {activeDefaultPreset ? (
              <>
                <div
                  className="mc-default-provider-tabs"
                  role="tablist"
                  aria-label={t('defaultModelsProviderTabs')}
                >
                  {verifiedPresets.map((item: any) => {
                    const selected = item.id === activeDefaultPreset.id;
                    return (
                      <button
                        key={item.id}
                        ref={(node) => { tabRefs.current[String(item.id)] = node; }}
                        type="button"
                        role="tab"
                        id={`mc-default-tab-${item.id}`}
                        aria-selected={selected}
                        aria-controls="mc-default-models-panel"
                        tabIndex={selected ? 0 : -1}
                        className={`mc-default-provider-tab${selected ? ' active' : ''}`}
                        onClick={() => activateDefaultPreset(item.id)}
                        onKeyDown={(event) => handleDefaultTabKeyDown(event, item.id)}
                      >
                        {item.name}
                      </button>
                    );
                  })}
                </div>
                <div
                  id="mc-default-models-panel"
                  role="tabpanel"
                  aria-labelledby={`mc-default-tab-${activeDefaultPreset.id}`}
                  className="mc-default-models"
                >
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
              </>
            ) : (
              <div className="mc-default-models-empty">
                <div className="mc-hint">{t('defaultModelsNeedVerification')}</div>
                <button
                  type="button"
                  className="mc-btn"
                  onClick={() => apiKeyInputRef.current?.focus()}
                >
                  {t('configureProvider')}
                </button>
              </div>
            )}
            {activeDefaultPreset?.id === 'baidu' ? <div className="mc-meta">{t('providerAdvancedInput')}</div> : null}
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
