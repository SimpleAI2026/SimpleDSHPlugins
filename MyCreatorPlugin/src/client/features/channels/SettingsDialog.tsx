import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Appearance } from '../../storage/works-storage.ts';
import { JimengSelect, type SelectOption } from '../../ui/JimengSelect.tsx';

interface Props {
  t: (key: string) => string;
  state: any;
  call: (action: string, payload?: Record<string, unknown>) => Promise<any>;
  appearance: Appearance;
  onAppearanceChange: (next: Appearance) => void;
  onClose: () => void;
  onUpdated: (nextState: any) => Promise<void>;
}

const CHANNEL_PRESETS = [
  {
    id: 'minimax',
    name: 'MiniMax Global',
    driver: 'minimax',
    baseUrl: 'https://api.minimax.io',
    models: ['image-01', 'image-01-live', 'MiniMax-Hailuo-2.3', 'MiniMax-Hailuo-2.3-Fast', 'MiniMax-Hailuo-02'],
    imageModel: 'image-01',
    videoModel: 'MiniMax-Hailuo-2.3',
  },
  {
    id: 'minimax-cn',
    name: 'MiniMax 中国（海螺）',
    driver: 'minimax',
    baseUrl: 'https://api.minimaxi.com',
    models: ['image-01', 'image-01-live', 'MiniMax-Hailuo-2.3', 'MiniMax-Hailuo-2.3-Fast', 'MiniMax-Hailuo-02'],
    imageModel: 'image-01',
    videoModel: 'MiniMax-Hailuo-2.3',
  },
  {
    id: 'openai',
    name: 'OpenAI Images',
    driver: 'openai-images',
    baseUrl: 'https://api.openai.com',
    models: ['gpt-image-1', 'dall-e-3'],
    imageModel: 'gpt-image-1',
    videoModel: '',
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow（硅基流动）',
    driver: 'openai-images',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: ['Kwai-Kolors/Kolors', 'black-forest-labs/FLUX.1-schnell'],
    imageModel: 'Kwai-Kolors/Kolors',
    videoModel: '',
  },
] as const;

type PresetId = typeof CHANNEL_PRESETS[number]['id'];

const APPEARANCE_OPTIONS = (t: (key: string) => string): SelectOption[] => [
  { value: 'auto', label: t('appearanceAuto') },
  { value: 'light', label: t('appearanceLight') },
  { value: 'dark', label: t('appearanceDark') },
];

function initialPresetId(channels: any[]): PresetId {
  const active = channels.find((ch) => ch.enabled && ch.configured)
    || channels.find((ch) => ch.enabled)
    || channels[0];
  const exact = CHANNEL_PRESETS.find((preset) => preset.id === active?.id);
  if (exact) return exact.id;
  const byEndpoint = CHANNEL_PRESETS.find((preset) => preset.baseUrl === active?.baseUrl);
  return byEndpoint?.id || 'minimax';
}

export function SettingsDialog({ t, state, call, appearance, onAppearanceChange, onClose, onUpdated }: Props) {
  const existing = Array.isArray(state?.channels) ? state.channels : [];
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const [presetId, setPresetId] = useState<PresetId>(() => initialPresetId(existing));
  const [apiKey, setApiKey] = useState('');
  const [configured, setConfigured] = useState(() => Boolean(existing.find((ch: any) => ch.id === initialPresetId(existing))?.configured));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const titleId = 'mc-settings-title';
  const preset = CHANNEL_PRESETS.find((item) => item.id === presetId) || CHANNEL_PRESETS[0];
  const presetOptions: SelectOption[] = CHANNEL_PRESETS.map((item) => ({
    value: item.id,
    label: item.name,
    description: item.videoModel ? t('presetSupportsImageVideo') : t('presetSupportsImage'),
  }));

  useEffect(() => {
    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (dialog.querySelector('.mc-select-trigger[aria-expanded="true"]')) return;
        e.preventDefault();
        onClose();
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
    const id = (CHANNEL_PRESETS.some((item) => item.id === next) ? next : 'minimax') as PresetId;
    setPresetId(id);
    setApiKey('');
    setConfigured(Boolean(existing.find((ch: any) => ch.id === id)?.configured));
    setMessage('');
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!configured && !apiKey.trim()) {
      setError(t('channelApiKeyRequired'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const presetIds = new Set<string>(CHANNEL_PRESETS.map((item) => item.id));
      const channels = [
        ...CHANNEL_PRESETS.map((item) => ({
          id: item.id,
          name: item.name,
          driver: item.driver,
          baseUrl: item.baseUrl,
          apiKey: item.id === preset.id ? apiKey.trim() : '',
          models: [...item.models],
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
          imageModel: preset.imageModel,
          videoModel: preset.videoModel,
          imageChannelId: preset.id,
          videoChannelId: preset.videoModel ? preset.id : '',
        },
      });
      await onUpdated(saved);
      setConfigured(true);
      setApiKey('');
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
          <button type="button" className="mc-btn" onClick={onClose}>{t('close')}</button>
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
          </fieldset>

          <fieldset className="mc-fieldset mc-channel-card">
            <legend>{t('presetTitle')}</legend>
            <div className="mc-field-stack">
              <label>{t('channelPresetLabel')}</label>
              <JimengSelect
                value={preset.id}
                options={presetOptions}
                width={320}
                onChange={selectPreset}
                ariaLabel={t('channelPresetLabel')}
              />
            </div>
            <div className="mc-field-stack">
              <label htmlFor="mc-channel-api-key">{t('channelApiKeyLabel')}</label>
              <div className="mc-row">
                <input
                  id="mc-channel-api-key"
                  className="mc-input tall wide"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={configured ? t('channelApiKeyKeep') : t('channelApiKeyInput')}
                  autoComplete="off"
                />
                <span className="mc-status-pill">
                  <span className={`mc-dot ${configured ? 'ok' : 'bad'}`} />
                  {configured ? t('channelConfigured') : t('channelNotConfigured')}
                </span>
              </div>
            </div>
          </fieldset>

          <fieldset className="mc-fieldset">
            <legend>{t('defaultModelsTitle')}</legend>
            <div className="mc-default-models">
              <div><span>{t('defaultImageModel')}</span><strong>{preset.imageModel}</strong></div>
              <div><span>{t('defaultVideoModel')}</span><strong>{preset.videoModel || t('presetVideoUnsupported')}</strong></div>
            </div>
            <div className="mc-meta">{t('defaultModelsHint')}</div>
          </fieldset>

          <div className="mc-modal-foot">
            <span className="mc-meta">
              {state?.canEditConfig ? t('configStorageProfile') : t('configStorageHint')}
            </span>
            <div className="mc-row">
              <button type="button" className="mc-btn" onClick={onClose}>{t('cancel')}</button>
              <button type="submit" className="mc-btn primary" disabled={busy || (!configured && !apiKey.trim())}>{t('save')}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
