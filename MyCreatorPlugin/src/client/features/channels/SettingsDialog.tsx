import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { ModeVisibility } from '../../types.ts';
import { JimengSelect, type SelectOption } from '../../ui/JimengSelect.tsx';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';
import { DirectoryPickerDialog } from '../media/DirectoryPickerDialog.tsx';

const KEY_MASK = '********';
type ProbeStatus = 'idle' | 'probing' | 'success' | 'error' | 'unsupported';

interface AgentModelEffort { id: string; name: string; description?: string }
interface AgentModelEntry { id: string; name: string; description?: string; efforts: AgentModelEffort[] }
interface AgentModelGroup { id: string; name: string; models: AgentModelEntry[] }
interface AgentCatalogState {
  status: 'loading' | 'ready' | 'unavailable' | 'error';
  /** 当前 DSH 是否提供会话模型选择能力；缺失时 AI 动作使用会话自身的模型。 */
  applySupported: boolean;
  reason: string;
  groups: AgentModelGroup[];
  dshDefault?: { provider: string; model: string; reasoningEffort?: string };
}

const AGENT_SELECTION_SEPARATOR = '::';

function splitAgentSelection(value: string): [string, string] {
  const index = value.indexOf(AGENT_SELECTION_SEPARATOR);
  return index < 0 ? ['', ''] : [value.slice(0, index), value.slice(index + AGENT_SELECTION_SEPARATOR.length)];
}

interface Props {
  t: (key: string) => string;
  /** null until the Host configuration has been read. */
  state: any;
  loadError?: string;
  onReload?: () => void;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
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

/** 未配置 outputDir 时 Host 的解析路径即默认产物目录；已配置时从工作区推导默认目录。 */
function defaultOutputDirOf(state: any): string {
  if (!state) return '';
  const configured = typeof state.outputDirConfigured === 'string' ? state.outputDirConfigured : '';
  if (!configured && typeof state.outputDir === 'string') return state.outputDir;
  const workspace = typeof state.defaultWorkspace === 'string' ? state.defaultWorkspace.trim().replace(/\/+$/, '') : '';
  if (workspace) return `${workspace}/mycreator-output`;
  return typeof state.outputDir === 'string' ? state.outputDir : '';
}

export function SettingsDialog({ t, state, loadError = '', onReload, call, modeVisibility, onModeVisibilityChange, onClose, onUpdated }: Props) {
  // Saving replaces the channel list, so it is only safe once that list has been read.
  const loaded = Array.isArray(state?.channels);
  const existing = loaded ? state.channels : [];
  const presets = Array.isArray(state?.providerPresets) && state.providerPresets.length > 0
    ? state.providerPresets
    : [FALLBACK_PRESET];
  const channelById = new Map<string, any>(existing.map((channel: any) => [String(channel.id), channel]));
  const apiKeyInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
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
  /** Which defaults the author picked; untouched ones are left as they are. */
  const chosen = useRef({ image: false, video: false, agent: false });
  const [agentCatalog, setAgentCatalog] = useState<AgentCatalogState>({ status: 'loading', applySupported: true, reason: '', groups: [] });
  const [agentSelection, setAgentSelection] = useState(() => (
    state?.agentProvider && state?.agentModel ? `${state.agentProvider}${AGENT_SELECTION_SEPARATOR}${state.agentModel}` : ''
  ));
  const [agentEffort, setAgentEffort] = useState<string>(() => (typeof state?.agentReasoningEffort === 'string' ? state.agentReasoningEffort : ''));
  const [agentError, setAgentError] = useState('');
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(() => state?.autoSaveEnabled !== false);
  const [saveDir, setSaveDir] = useState<string>(() => (typeof state?.outputDirConfigured === 'string' ? state.outputDirConfigured : ''));
  const [defaultDir, setDefaultDir] = useState<string>(() => defaultOutputDirOf(state));
  const [saveError, setSaveError] = useState('');
  const [browseSaveDir, setBrowseSaveDir] = useState(false);
  const saveChosen = useRef({ enabled: false, dir: false });
  const agentGeneration = useRef(0);
  const callRef = useRef(call);
  callRef.current = call;
  const tRef = useRef(t);
  tRef.current = t;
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
  // The callback is held by ref, so parent redraws never tear the trap down and move focus.
  const dialogRef = useDialogFocus(true, handleClose);

  useEffect(() => () => {
    probeGeneration.current += 1;
    probeController.current?.abort();
    probeController.current = null;
  }, []);

  useEffect(() => {
    if (!state) return;
    const configured = typeof state.outputDirConfigured === 'string' ? state.outputDirConfigured : '';
    if (!configured && typeof state.outputDir === 'string' && state.outputDir) setDefaultDir(state.outputDir);
  }, [state?.outputDir, state?.outputDirConfigured]);

  useEffect(() => {
    const generation = ++agentGeneration.current;
    const controller = new AbortController();
    void (async () => {
      try {
        const result = await callRef.current('agent_models', {}, controller.signal);
        if (generation !== agentGeneration.current) return;
        const groups: AgentModelGroup[] = Array.isArray(result?.groups) ? result.groups : [];
        if (result?.available !== true || groups.length === 0) {
          setAgentCatalog({
            status: 'unavailable',
            applySupported: result?.applySupported !== false,
            reason: String(result?.reason || tRef.current('agentModelUnavailableReason')),
            groups: [],
          });
          return;
        }
        setAgentCatalog({ status: 'ready', applySupported: result.applySupported !== false, reason: '', groups, dshDefault: result.dshDefault });
      } catch (error: any) {
        if (generation !== agentGeneration.current || controller.signal.aborted) return;
        setAgentCatalog({ status: 'error', applySupported: true, reason: error?.message || tRef.current('hostStateFailed'), groups: [] });
      }
    })();
    return () => {
      agentGeneration.current += 1;
      controller.abort();
    };
  }, []);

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
      chosen.current = { image: true, video: true, agent: chosen.current.agent };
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
    if (!loaded || busy || probeController.current || probeStatus === 'probing') return;
    if (!configured && !apiKey.trim()) {
      setError(t('channelApiKeyRequired'));
      return;
    }
    setBusy(true);
    setError('');
    setSaveError('');
    setMessage('');
    try {
      const defaultProvider = activeDefaultPreset || preset;
      const usingSelectedDefaults = Boolean(activeDefaultPreset);
      const typedKey = apiKey.trim();
      const verifiedChannels = Array.from(new Set([
        ...existing
          .filter((channel: any) => channel?.verified === true)
          .map((channel: any) => String(channel.id)),
        ...verifiedSession,
      ]));
      // Every channel goes back exactly as read; only the edited one gets its new key.
      const channels = existing.map((channel: any) => {
        const edited = channel.id === preset.id && typedKey !== '';
        // Entering a key adopts the preset's driver, which migrates a legacy channel of the same id.
        const driver = edited ? driverForPreset(preset) : String(channel.driver || 'minimax');
        return {
          id: String(channel.id || ''),
          name: String(channel.name || channel.id || ''),
          driver,
          baseUrl: edited && (channel.driver !== driver || !channel.baseUrl) ? preset.baseUrl : String(channel.baseUrl || ''),
          apiKey: edited ? typedKey : '',
          models: Array.isArray(channel.models) ? channel.models : [],
          enabled: edited ? true : channel.enabled !== false,
        };
      });
      if (typedKey && !channelById.has(String(preset.id))) {
        channels.push({
          id: preset.id,
          name: preset.name,
          driver: driverForPreset(preset),
          baseUrl: preset.baseUrl,
          apiKey: typedKey,
          models: [...new Set<string>((preset.models || []).map((model: any) => String(model.id)))],
          enabled: true,
        });
      }
      const patch: Record<string, unknown> = { channels, verifiedChannels };
      if (chosen.current.agent) {
        const [provider, model] = splitAgentSelection(agentSelection);
        patch.agentProvider = provider;
        patch.agentModel = model;
        patch.agentReasoningEffort = provider && model ? agentEffort : '';
      }
      for (const [kind, picked] of [['image', imageModel], ['video', videoModel]] as const) {
        const current = channelById.get(String(state?.[`${kind}ChannelId`] || ''));
        const usable = Boolean(current?.configured) && current?.enabled !== false;
        // Fill a default nothing usable holds; otherwise change it only when the author chose.
        if (!chosen.current[kind] && usable) continue;
        const model = effectivePresetModel(defaultProvider, kind,
          usingSelectedDefaults ? picked : defaultProvider[`${kind}Model`]);
        // Picking a provider without this media type clears the binding, as the picker shows it.
        if (!model && !chosen.current[kind]) continue;
        patch[`${kind}Model`] = model;
        patch[`${kind}ChannelId`] = model ? defaultProvider.id : '';
      }
      if (saveChosen.current.enabled) patch.autoSaveEnabled = autoSaveEnabled;
      if (saveChosen.current.dir) patch.outputDir = saveDir;
      const saved = await call('config', { patch });
      await onUpdated(saved);
      chosen.current = { image: false, video: false, agent: false };
      saveChosen.current = { enabled: false, dir: false };
      if (typeof saved?.autoSaveEnabled === 'boolean') setAutoSaveEnabled(saved.autoSaveEnabled);
      if (typeof saved?.outputDirConfigured === 'string') setSaveDir(saved.outputDirConfigured);
      setConfigured(true);
      setApiKey('');
      invalidateProbe({ keepVerification: true });
      setMessage(t('saveSuccess'));
    } catch (err: any) {
      if (err?.code === 'invalid_output_dir') {
        setSaveError(err?.message || t('saveFailed'));
      } else if (typeof err?.code === 'string' && err.code.startsWith('agent_')) {
        setAgentError(t('agentModelSaveRejected').replace('{reason}', err?.message || t('saveFailed')));
      } else {
        setError(err?.message || t('saveFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const agentModelOptions: SelectOption[] = [
    { value: '', label: t('agentModelFollowDefault') },
    ...agentCatalog.groups.flatMap((group) => [
      { value: `hdr:${group.id}`, label: group.name, header: true },
      ...group.models.map((model) => ({
        value: `${group.id}${AGENT_SELECTION_SEPARATOR}${model.id}`,
        label: model.name,
        ...(model.description ? { description: model.description } : {}),
      })),
    ]),
  ];
  const [agentProvider, agentModel] = splitAgentSelection(agentSelection);
  const agentEfforts = agentCatalog.groups
    .find((group) => group.id === agentProvider)?.models.find((model) => model.id === agentModel)?.efforts || [];
  const agentEffortOptions: SelectOption[] = [
    { value: '', label: t('agentModelFollowModel') },
    ...agentEfforts.map((effort) => ({
      value: effort.id,
      label: effort.name,
      ...(effort.description ? { description: effort.description } : {}),
    })),
  ];
  const selectAgentModel = (next: string) => {
    chosen.current.agent = true;
    setAgentError('');
    setAgentSelection(next);
    const [provider, model] = splitAgentSelection(next);
    const efforts = agentCatalog.groups
      .find((group) => group.id === provider)?.models.find((item) => item.id === model)?.efforts || [];
    setAgentEffort((current) => (efforts.some((effort) => effort.id === current) ? current : ''));
  };
  const selectAgentEffort = (next: string) => {
    chosen.current.agent = true;
    setAgentError('');
    setAgentEffort(next);
  };

  const handlePickSaveDir = async () => {
    setSaveError('');
    try {
      const picked = await call('pick_output_directory');
      if (picked?.cancelled) return;
      if (picked?.kind === 'browse') {
        setBrowseSaveDir(true);
        return;
      }
      if (picked?.kind !== 'native' || !picked.path) throw new Error(t('directoryPickerUnavailable'));
      saveChosen.current.dir = true;
      setSaveDir(String(picked.path));
    } catch (err: any) {
      setSaveError(err?.message || t('saveFailed'));
    }
  };

  return (
    <>
    <div className="mc-modal-backdrop" role="presentation">
      <div
        className="mc-modal mc-settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="mc-modal-head mc-settings-head">
          <span id={titleId}>{t('settingsTitle')}</span>
          <button type="button" className="mc-btn" onClick={handleClose}>{t('close')}</button>
        </div>
        <form className="mc-settings-form" onSubmit={handleSubmit}>
          <div className="mc-modal-body mc-settings-body">
            {!loaded ? (
              <div className={`mc-notice mc-row ${loadError ? 'error' : 'warning'}`} role="status">
                <span>{loadError ? `${t('settingsLoadFailed')}: ${loadError}` : t('settingsLoading')}</span>
                {onReload ? <button type="button" className="mc-btn compact" onClick={onReload}>{t('retry')}</button> : null}
              </div>
            ) : null}
            {error ? <div className="mc-notice error" role="alert">{error}</div> : null}
            {message ? <div className="mc-notice info">{message}</div> : null}

            <section className="mc-settings-section mc-settings-modes" role="group" aria-labelledby="mc-settings-modes-title">
              <h3 id="mc-settings-modes-title" className="mc-settings-section-title">{t('modesSectionTitle')}</h3>
              <p className="mc-hint">{t('modesImmediate')}</p>
              <div className="mc-settings-grid">
                <label className="mc-settings-row-label" htmlFor="mc-settings-show-novel">{t('modeShowNovel')}</label>
                <div className="mc-settings-row-control">
                  <span className="mc-toggle-row">
                    <input
                      id="mc-settings-show-novel"
                      type="checkbox"
                      checked={modeVisibility.novel}
                      onChange={(event) => onModeVisibilityChange({ ...modeVisibility, novel: event.target.checked })}
                      aria-label={t('modeShowNovel')}
                    />
                    <span className="mc-toggle-check" aria-hidden="true" />
                  </span>
                </div>
                <label className="mc-settings-row-label" htmlFor="mc-settings-show-game">{t('modeShowGame')}</label>
                <div className="mc-settings-row-control">
                  <span className="mc-toggle-row">
                    <input
                      id="mc-settings-show-game"
                      type="checkbox"
                      checked={modeVisibility.game}
                      onChange={(event) => onModeVisibilityChange({ ...modeVisibility, game: event.target.checked })}
                      aria-label={t('modeShowGame')}
                    />
                    <span className="mc-toggle-check" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </section>

            <section className="mc-settings-section mc-settings-channels" role="group" aria-labelledby="mc-settings-channels-title">
              <h3 id="mc-settings-channels-title" className="mc-settings-section-title">{t('channelsSectionTitle')}</h3>
              <p className="mc-hint">{t('channelSettingsDesc')}</p>
              <div className="mc-settings-grid">
                <span className="mc-settings-row-label">{t('channelPresetLabel')}</span>
                <div className="mc-settings-row-control">
                  <div className="mc-row">
                    <JimengSelect
                      value={preset.id}
                      options={presetOptions}
                      onChange={selectPreset}
                      ariaLabel={t('channelPresetLabel')}
                    />
                    <a className="mc-doc-link" href={preset.docsUrl} target="_blank" rel="noopener noreferrer" aria-label={t('viewProviderDocs')}>
                      {t('viewProviderDocs')}
                    </a>
                  </div>
                </div>
                <label className="mc-settings-row-label" htmlFor="mc-channel-api-key">{t('channelApiKeyLabel')}</label>
                <div className="mc-settings-row-control">
                  <div className="mc-row mc-key-row">
                    <input
                      id="mc-channel-api-key"
                      ref={apiKeyInputRef}
                    className="mc-input wide"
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
              </div>
              {legacyMote ? <div className="mc-meta">{t('legacyMoteChannel')}</div> : null}
            </section>

            <section className="mc-settings-section mc-settings-media-models" role="group" aria-labelledby="mc-settings-media-models-title">
              <h3 id="mc-settings-media-models-title" className="mc-settings-section-title">{t('defaultModelsTitle')}</h3>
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
                    className="mc-default-models mc-settings-grid"
                  >
                    <span className="mc-settings-row-label">{t('defaultImageModel')}</span>
                    <div className="mc-settings-row-control">
                      <JimengSelect
                        value={imageModel}
                        options={imageOptions}
                        onChange={(next) => { chosen.current.image = true; setImageModel(next); }}
                        ariaLabel={t('defaultImageModel')}
                      />
                    </div>
                    <span className="mc-settings-row-label">{t('defaultVideoModel')}</span>
                    <div className="mc-settings-row-control">
                      <JimengSelect
                        value={videoOptions.length > 0 ? videoModel : ''}
                        options={videoOptions}
                        onChange={(next) => { chosen.current.video = true; setVideoModel(next); }}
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
            </section>

            <section className="mc-settings-section mc-settings-save" role="group" aria-labelledby="mc-settings-save-title">
              <h3 id="mc-settings-save-title" className="mc-settings-section-title">{t('saveSectionTitle')}</h3>
              <p className="mc-hint">{t('autoSaveHint')}</p>
              <div className="mc-settings-grid">
                <label className="mc-settings-row-label" htmlFor="mc-settings-auto-save">{t('autoSaveLabel')}</label>
                <div className="mc-settings-row-control">
                  <span className="mc-toggle-row">
                    <input
                      id="mc-settings-auto-save"
                      type="checkbox"
                      checked={autoSaveEnabled}
                      onChange={(event) => {
                        saveChosen.current.enabled = true;
                        setAutoSaveEnabled(event.target.checked);
                      }}
                      aria-label={t('autoSaveLabel')}
                    />
                    <span className="mc-toggle-check" aria-hidden="true" />
                  </span>
                </div>
                <span className="mc-settings-row-label">{t('autoSaveDirLabel')}</span>
                <div className="mc-settings-row-control">
                  <div className="mc-save-dir-text" title={saveDir || defaultDir}>
                    {saveDir ? saveDir : `${t('autoSaveDirDefaultPrefix')}${defaultDir}`}
                  </div>
                  <div className="mc-row">
                    <button type="button" className="mc-btn" onClick={() => void handlePickSaveDir()}>{t('chooseSaveDirButton')}</button>
                    <button
                      type="button"
                      className="mc-btn"
                      disabled={saveDir === ''}
                      onClick={() => {
                        saveChosen.current.dir = true;
                        setSaveDir('');
                        setSaveError('');
                      }}
                    >
                      {t('restoreDefaultDirButton')}
                    </button>
                  </div>
                </div>
              </div>
              {saveError ? <div className="mc-notice error" role="alert">{saveError}</div> : null}
            </section>

            <section className="mc-settings-section mc-agent-model" role="group" aria-labelledby="mc-agent-model-title">
              <h3 id="mc-agent-model-title" className="mc-settings-section-title">{t('agentModelTitle')}</h3>
              <p className="mc-hint">{t('agentModelDesc')}</p>
              {agentCatalog.status === 'loading' ? <div className="mc-hint" role="status">{t('agentModelLoading')}</div> : null}
              {agentCatalog.status === 'unavailable' || agentCatalog.status === 'error' ? (
                <div className="mc-notice warning" role="status">
                  {t(agentCatalog.status === 'error' ? 'agentModelLoadFailed' : 'agentModelUnavailable').replace('{reason}', agentCatalog.reason)}
                </div>
              ) : null}
              {agentCatalog.status === 'ready' && !agentCatalog.applySupported ? (
                <div className="mc-notice warning" role="status">{t('agentModelDegraded')}</div>
              ) : null}
              {agentError ? <div className="mc-notice error" role="alert">{agentError}</div> : null}
              {agentCatalog.status === 'ready' ? (
                <div className="mc-settings-grid">
                  <span className="mc-settings-row-label">{t('agentModelLabel')}</span>
                  <div className="mc-settings-row-control">
                    <JimengSelect
                      value={agentSelection}
                      options={agentModelOptions}
                      onChange={selectAgentModel}
                      ariaLabel={t('agentModelLabel')}
                    />
                  </div>
                  <span className="mc-settings-row-label">{t('agentReasoningLabel')}</span>
                  <div className="mc-settings-row-control">
                    <JimengSelect
                      value={agentEffort}
                      options={agentEffortOptions}
                      onChange={selectAgentEffort}
                      ariaLabel={t('agentReasoningLabel')}
                      disabled={agentEfforts.length === 0}
                    />
                  </div>
                </div>
              ) : null}
              {agentCatalog.status === 'ready' && agentCatalog.dshDefault ? (
                <div className="mc-meta">
                  {t('agentModelCurrentDefault').replace('{model}', `${agentCatalog.dshDefault.provider} / ${agentCatalog.dshDefault.model}`)}
                </div>
              ) : null}
            </section>
          </div>

          <div className="mc-modal-foot mc-settings-foot">
            <span className="mc-meta">
              {state?.canEditConfig ? t('configStorageProfile') : t('configStorageHint')}
            </span>
            <div className="mc-row">
              <button type="button" className="mc-btn" onClick={handleClose}>{t('close')}</button>
              <button type="submit" className="mc-btn primary" disabled={!loaded || busy || probeStatus === 'probing' || (!configured && !apiKey.trim())}>{t('settingsSaveChannels')}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
    {browseSaveDir ? (
      <DirectoryPickerDialog
        t={t}
        call={call}
        onClose={() => setBrowseSaveDir(false)}
        onSelect={async (path: string) => {
          saveChosen.current.dir = true;
          setSaveDir(path);
          setSaveError('');
          setBrowseSaveDir(false);
        }}
      />
    ) : null}
    </>
  );
}
