import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import zhRaw from '../../../locale/zh-CN.json' with { type: 'json' };
import enRaw from '../../../locale/en.json' with { type: 'json' };

export type LocaleCode = 'zh-CN' | 'en';
export type LanguagePreference = 'followDSH' | LocaleCode;
export type TranslateValues = Record<string, string | number>;

export const LOCALE_NS = 'multica';
export const LOCALE_STORAGE_KEY = 'multica.locale.v1';

const DICTS: Record<LocaleCode, Record<string, string>> = {
  'zh-CN': zhRaw as Record<string, string>,
  en: enRaw as Record<string, string>,
};

function serviceToLocale(value: unknown): LocaleCode | null {
  if (typeof value !== 'string') return null;
  const normalized = value.toLowerCase();
  return normalized.startsWith('zh') ? 'zh-CN' : normalized.startsWith('en') ? 'en' : null;
}

function browserLocale(): LocaleCode {
  if (typeof document !== 'undefined' && document.documentElement?.lang) return document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
  if (typeof navigator !== 'undefined' && navigator.language) return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
  return 'en';
}

function storedPreference(): LanguagePreference {
  try {
    const value = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return value === 'zh-CN' || value === 'en' ? value : 'followDSH';
  } catch { return 'followDSH'; }
}

function interpolate(template: string, values?: TranslateValues): string {
  if (!values) return template;
  return template.replace(/\{\{(\w+)\}\}|\{(\w+)\}/g, (match, doubleName, singleName) => {
    const name = doubleName ?? singleName;
    return name in values ? String(values[name]) : match;
  });
}

export function placeholdersOf(template: string): string[] {
  return [...template.matchAll(/\{\{(\w+)\}\}|\{(\w+)\}/g)].map((match) => (match[1] ?? match[2])!).sort();
}

function safeHostMessage(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('message' in error)) return null;
  const message = String((error as { message?: unknown }).message ?? '').split(/\r?\n/, 1)[0]!.trim();
  if (!message || /\b(?:SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|PRAGMA\s+\w+|SQLITE_(?:ERROR|CONSTRAINT))\b/i.test(message)) return null;
  return message.replaceAll(/(?:[A-Za-z]:\\[^\s]+|\/[^\s]+)/g, '[path]').slice(0, 500);
}

export class MulticaLocaleRuntime {
  private service: any = null;
  private bound: ((key: string, params?: Record<string, unknown>) => string) | null = null;
  private disposers: Array<() => void> = [];
  private listeners = new Set<() => void>();
  private version = 0;
  private preference: LanguagePreference = storedPreference();
  private configLocale: 'followDSH' | LocaleCode = 'followDSH';
  private serviceLocale: LocaleCode | null = null;

  t = (key: string, values?: TranslateValues): string => {
    const active = this.locale;
    let template = DICTS[active][key];
    if (template === undefined && values?.count !== undefined) {
      const suffix = active === 'en' && Number(values.count) === 1 ? '_one' : '_other';
      template = DICTS[active][`${key}${suffix}`];
    }
    if (template !== undefined) return interpolate(template, values);
    if (this.bound && this.serviceActiveMatches(active)) {
      const fromService = this.bound(key);
      if (fromService && fromService !== key) return interpolate(fromService, values);
    }
    template = active === 'en' && values?.count !== undefined ? DICTS.en[key] : DICTS[active][`${key}_other`] ?? DICTS.en[key] ?? DICTS.en[`${key}_other`];
    if (template !== undefined) return interpolate(template, values);
    if (typeof console !== 'undefined') console.warn(`[multica] missing locale key: ${key}`);
    return active === 'zh-CN' ? '未翻译文本' : 'Untranslated text';
  };

  get locale(): LocaleCode {
    if (this.preference !== 'followDSH') return this.preference;
    if (this.configLocale !== 'followDSH') return this.configLocale;
    return this.serviceLocale ?? browserLocale();
  }

  get languagePreference(): LanguagePreference { return this.preference; }

  getSnapshot = (): number => this.version;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  setPreference = (preference: LanguagePreference): void => {
    this.preference = preference;
    try {
      if (preference === 'followDSH') window.localStorage.removeItem(LOCALE_STORAGE_KEY);
      else window.localStorage.setItem(LOCALE_STORAGE_KEY, preference);
    } catch { /* optional UI preference */ }
    this.publish();
  };

  setConfigLocale(value: 'followDSH' | LocaleCode | undefined): void {
    const next = value === 'zh-CN' || value === 'en' ? value : 'followDSH';
    if (next === this.configLocale) return;
    this.configLocale = next;
    this.publish();
  }

  formatDate = (value: string | number | Date, options?: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(this.locale, options ?? { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));

  has = (key: string): boolean => Object.hasOwn(DICTS[this.locale], key) || Object.hasOwn(DICTS.en, key);

  enumLabel = (group: string, value: string): string => this.has(`enum.${group}.${value}`) ? this.t(`enum.${group}.${value}`) : value;

  statusLabel = (status: string): string => this.enumLabel('status', status);

  priorityLabel = (priority: string): string => this.enumLabel('priority', priority);

  runStatusLabel = (status: string): string => this.enumLabel('runStatus', status);

  errorMessage = (error: unknown): string => {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
    const key = code ? ({
      model_unavailable: 'error.modelUnavailable', runtime_required: 'error.runtimeRequired', model_selection_rejected: 'error.modelSelectionRejected',
      host_unavailable: 'error.hostUnavailable', network_error: 'error.hostUnavailable', http_error: 'error.hostUnavailable',
    } as Record<string, string>)[code] : undefined;
    if (!key && code && this.has(`error.code.${code}`)) return this.t(`error.code.${code}`);
    if (key) return this.t(key);
    return safeHostMessage(error) ?? this.t('error.generic');
  };

  register(ctx: any): void {
    const service = ctx?.get?.('locale');
    if (!service) return;
    this.service = service;
    const dicts = { zh: DICTS['zh-CN'], 'zh-CN': DICTS['zh-CN'], en: DICTS.en };
    let disposeRegister: (() => void) | undefined;
    if (typeof service.register === 'function') {
      const registration = () => {
        try { disposeRegister = service.register(LOCALE_NS, dicts); }
        catch { disposeRegister = service.register(LOCALE_NS, { zh: dicts.zh, en: dicts.en }); }
        return disposeRegister;
      };
        if (typeof ctx.effect === 'function') ctx.effect(registration, 'multica: locale dictionaries');
      else this.disposers.push(registration() ?? (() => {}));
    }
    if (typeof service.bind === 'function') this.bound = service.bind(LOCALE_NS);
    const readServiceLocale = () => service.getLocale?.()?.active ?? service.getSnapshot?.()?.active;
    this.serviceLocale = serviceToLocale(readServiceLocale());
    if (typeof service.subscribe === 'function') {
      const unsubscribe = service.subscribe(() => { this.serviceLocale = serviceToLocale(readServiceLocale()); this.publish(); });
      if (typeof unsubscribe === 'function') this.disposers.push(unsubscribe);
    }

    this.publish();
  }

  dispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.listeners.clear();
    this.service = null;
    this.bound = null;
  }

  private serviceActiveMatches(active: LocaleCode): boolean { return serviceToLocale(this.service?.getLocale?.()?.active) === active; }

  private publish(): void {
    this.version += 1;
    for (const listener of [...this.listeners]) listener();
  }
}

const LocaleContext = createContext<MulticaLocaleRuntime | null>(null);

export function LocaleProvider({ runtime, children }: { runtime: MulticaLocaleRuntime; children: ReactNode }) {
  useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  return createElement(LocaleContext.Provider, { value: runtime }, children);
}

const emptySubscribe = () => () => {};
const emptySnapshot = () => 0;

export function useOptionalMulticaLocale(): MulticaLocaleRuntime | null {
  const value = useContext(LocaleContext);
  useSyncExternalStore(value?.subscribe ?? emptySubscribe, value?.getSnapshot ?? emptySnapshot, emptySnapshot);
  return value;
}

export function useMulticaLocale(): MulticaLocaleRuntime {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('Multica components must be rendered inside LocaleProvider');
  useSyncExternalStore(value.subscribe, value.getSnapshot, value.getSnapshot);
  return value;
}
