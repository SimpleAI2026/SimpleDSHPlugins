import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { InspirationBrowse } from '../../app/console-store.ts';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';

export type InspirationMediaType = 'image' | 'video';

export interface InspirationCase {
  id: string;
  name: string;
  type: InspirationMediaType;
  prompt: string;
  description: string;
  source: string;
  sourceId: string;
  image: string;
  thumbnail?: string;
  category: string;
  sourceCategory?: string;
  sourceUrl?: string;
  author?: string;
  imageAlt?: string;
  tags?: string[];
  featured?: boolean;
  additionalAttributions?: Array<{ source: string; sourceId: string; sourceUrl?: string; author?: string }>;
}

export interface InspirationSourceMeta {
  id: string;
  name: string;
  repository: string;
  commit: string;
  license: string;
  licenseNote?: string;
  attribution: string;
}

export interface InspirationLibrary {
  schemaVersion: 2;
  id: string;
  name: string;
  description: string;
  caseCount: number;
  sources: InspirationSourceMeta[];
  cases: InspirationCase[];
}

export interface InspirationLibrarySummary {
  id: string;
  name: string;
  description: string;
  caseCount: number;
  package: string;
  sources: InspirationSourceMeta[];
}

export interface InspirationCatalog {
  schemaVersion: 2;
  libraries: InspirationLibrarySummary[];
  total: number;
}

interface Props {
  t: (key: string) => string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  storage: any;
  onUsePrompt: (prompt: string, mediaType: InspirationMediaType) => void;
  /** Where the author was, kept by the plugin so leaving the page loses nothing. */
  browse: InspirationBrowse;
}

type Language = 'zh' | 'en';

const FAVORITES_PAGE_LIMIT = 60;
let catalogCache: InspirationCatalog | null = null;
let catalogPromise: Promise<InspirationCatalog> | null = null;
const libraryCache = new Map<string, InspirationLibrary>();
const libraryPromises = new Map<string, Promise<InspirationLibrary>>();
const HAYSTACK_CACHE = new WeakMap<InspirationCase, string>();

const LIBRARY_LABEL_KEYS: Record<string, string> = {
  'gpt-images': 'inspirationLibraryGpt',
  'nano-banana': 'inspirationLibraryNano',
  styles: 'inspirationLibraryStyles',
  seedance: 'inspirationLibrarySeedance',
  'ad-video': 'inspirationLibraryAdVideo',
  'other-videos': 'inspirationLibraryOtherVideos',
};

const TAG_MAP_ZH: Record<string, string> = {
  'Architecture & Spaces': '建筑空间',
  'Brand & Logos': '品牌 Logo',
  'Characters & People': '角色人物',
  'Charts & Infographics': '图表信息图',
  'Documents & Publishing': '文档出版',
  'Editing & Reference': '编辑与参考',
  'Game & Entertainment': '游戏娱乐',
  'History & Classical Themes': '历史古典',
  'Illustration & Art': '插画艺术',
  'Other Use Cases': '其他案例',
  'Photography & Realism': '摄影写真',
  'Posters & Typography': '海报排版',
  'Products & E-commerce': '产品电商',
  'Scenes & Storytelling': '场景故事',
  'UI & Interfaces': 'UI 界面',
  '3D': '3D 渲染',
  Architecture: '建筑空间',
  Brand: '品牌视觉',
  Character: '角色人物',
  Characters: '人物群像',
  Charts: '图表图解',
  Classical: '古典艺术',
  Documents: '文档出版',
  History: '历史人文',
  Illustration: '插画手绘',
  Infographic: '信息图表',
  Photography: '摄影写真',
  Poster: '海报封面',
  Product: '产品设计',
  Products: '商业产品',
  Realistic: '写实逼真',
  Scenes: '场景概念',
  UI: 'UI 界面',
  Commerce: '商业电商',
  Creative: '创意设计',
  Education: '教育科普',
  Fashion: '时尚潮流',
  Food: '美食餐饮',
  Social: '社媒传播',
  Story: '故事剧情',
  Tech: '科技未来',
  Travel: '旅游出行',
  Art: '艺术创作',
  Minimalist: '极简主义',
  Vintage: '复古胶片',
  Cyberpunk: '赛博朋克',
  Anime: '二次元日系',
  Watercolor: '水彩手绘',
  'Oil Painting': '油画质感',
};

function translateTag(name: string, language: Language): string {
  return language === 'zh' ? TAG_MAP_ZH[name] ?? name : name;
}

function libraryLabel(library: InspirationLibrarySummary, t: (key: string) => string): string {
  const key = LIBRARY_LABEL_KEYS[library.id];
  if (key) {
    const translated = t(key);
    if (translated && translated !== key) return translated;
  }
  return library.name;
}

function isHttpImage(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

type InspirationImageVariant = 'thumbnail' | 'original';

function imageUrl(libraryId: string, item: InspirationCase, attempt: number, variant: InspirationImageVariant): string {
  if (variant === 'thumbnail' && item.thumbnail) {
    const query = `libraryId=${encodeURIComponent(libraryId)}&caseId=${encodeURIComponent(item.id)}&variant=thumbnail${attempt > 0 ? `&retry=${attempt}` : ''}`;
    const fallback = `/api/mycreator/inspiration-image?${query}`;
    try {
      const base = typeof document !== 'undefined' ? document.baseURI || '' : '';
      if (base && base.endsWith('/')) return new URL(`api/mycreator/inspiration-image?${query}`, base).href;
    } catch {
      /* use the absolute fallback */
    }
    return fallback;
  }
  if (isHttpImage(item.image)) {
    if (attempt <= 0) return item.image;
    return `${item.image}${item.image.includes('?') ? '&' : '?'}retry=${attempt}`;
  }
  const query = `libraryId=${encodeURIComponent(libraryId)}&caseId=${encodeURIComponent(item.id)}${attempt > 0 ? `&retry=${attempt}` : ''}`;
  const fallback = `/api/mycreator/inspiration-image?${query}`;
  try {
    const base = typeof document !== 'undefined' ? document.baseURI || '' : '';
    if (base && base.endsWith('/')) return new URL(`api/mycreator/inspiration-image?${query}`, base).href;
  } catch {
    /* use the absolute fallback */
  }
  return fallback;
}

function isSourceMeta(value: any): value is InspirationSourceMeta {
  return Boolean(value) && typeof value.id === 'string' && typeof value.name === 'string' && typeof value.repository === 'string'
    && typeof value.license === 'string' && typeof value.commit === 'string' && typeof value.attribution === 'string';
}

function isCase(value: any): value is InspirationCase {
  return Boolean(value) && typeof value.id === 'string' && typeof value.name === 'string'
    && (value.type === 'image' || value.type === 'video') && typeof value.prompt === 'string'
    && typeof value.description === 'string' && typeof value.source === 'string' && typeof value.sourceId === 'string'
    && typeof value.image === 'string' && typeof value.category === 'string'
    && (value.thumbnail === undefined || typeof value.thumbnail === 'string');
}

function isCatalog(value: any): value is InspirationCatalog {
  return Boolean(value)
    && value.schemaVersion === 2
    && Array.isArray(value.libraries)
    && value.libraries.length > 0
    && value.libraries.every((library: any) => Boolean(library)
      && typeof library.id === 'string'
      && typeof library.name === 'string'
      && typeof library.description === 'string'
      && typeof library.caseCount === 'number'
      && typeof library.package === 'string'
      && Array.isArray(library.sources)
      && library.sources.every(isSourceMeta));
}

function isLibrary(value: any, libraryId: string): value is InspirationLibrary {
  return Boolean(value)
    && value.schemaVersion === 2
    && value.id === libraryId
    && typeof value.name === 'string'
    && typeof value.description === 'string'
    && Array.isArray(value.sources)
    && value.sources.every(isSourceMeta)
    && Array.isArray(value.cases)
    && value.cases.every(isCase)
    && value.caseCount === value.cases.length;
}

function validCatalogFromResponse(response: any): InspirationCatalog {
  const candidate = response?.catalog ?? response;
  if (!isCatalog(candidate)) throw new Error('invalid inspiration catalog');
  return candidate;
}

function validLibraryFromResponse(response: any, libraryId: string): InspirationLibrary {
  const candidate = response?.library ?? response;
  if (!isLibrary(candidate, libraryId)) throw new Error('invalid inspiration library');
  return candidate;
}

function loadCatalog(call: Props['call']): Promise<InspirationCatalog> {
  if (catalogCache) return Promise.resolve(catalogCache);
  if (catalogPromise) return catalogPromise;
  catalogPromise = call('inspirations')
    .then((response) => {
      const catalog = validCatalogFromResponse(response);
      catalogCache = catalog;
      return catalog;
    })
    .finally(() => { catalogPromise = null; });
  return catalogPromise;
}

function loadLibrary(call: Props['call'], libraryId: string): Promise<InspirationLibrary> {
  const cached = libraryCache.get(libraryId);
  if (cached) return Promise.resolve(cached);
  const pending = libraryPromises.get(libraryId);
  if (pending) return pending;
  const promise = call('inspiration-library', { libraryId })
    .then((response) => {
      const library = validLibraryFromResponse(response, libraryId);
      libraryCache.set(libraryId, library);
      return library;
    })
    .finally(() => { libraryPromises.delete(libraryId); });
  libraryPromises.set(libraryId, promise);
  return promise;
}

function buildHaystack(item: InspirationCase): string {
  const cached = HAYSTACK_CACHE.get(item);
  if (cached !== undefined) return cached;
  const tags = item.tags ?? [];
  const text = [
    item.name,
    item.prompt,
    item.description,
    item.category,
    translateTag(item.category, 'zh'),
    item.source,
    item.author ?? '',
    ...(item.additionalAttributions ?? []).flatMap((attribution) => [attribution.source, attribution.author ?? '']),
    ...tags,
    ...tags.map((value) => translateTag(value, 'zh')),
  ].join('\n').toLowerCase();
  HAYSTACK_CACHE.set(item, text);
  return text;
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* try the legacy fallback */
  }
  try {
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function InspirationMedia({
  libraryId,
  item,
  t,
  alt,
  className,
  variant = 'thumbnail',
}: {
  libraryId: string;
  item: InspirationCase;
  t: (key: string) => string;
  alt?: string;
  className?: string;
  variant?: InspirationImageVariant;
}) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(false);
    setAttempt(0);
  }, [libraryId, item.id, variant]);
  if (failed) {
    return (
      <div className={`mc-insp-image-fail${className ? ` ${className}` : ''}`}>
        <span>{t('inspirationImageFailed')}</span>
        <button
          type="button"
          className="mc-insp-image-retry"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setFailed(false);
            setAttempt((value) => value + 1);
          }}
        >
          {t('inspirationRetry')}
        </button>
      </div>
    );
  }
  return (
    <img
      className={className}
      src={imageUrl(libraryId, item, attempt, variant)}
      alt={alt ?? item.imageAlt ?? item.name}
      loading={variant === 'original' ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
    />
  );
}

export function InspirationView({ t, call, storage, onUsePrompt, browse }: Props) {
  const [catalog, setCatalog] = useState<InspirationCatalog | null>(() => catalogCache);
  const [catalogLoading, setCatalogLoading] = useState(() => catalogCache === null);
  const [catalogError, setCatalogError] = useState('');
  const [activeLibraryId, setActiveLibraryId] = useState(browse.libraryId);
  const [library, setLibrary] = useState<InspirationLibrary | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [libraryRetry, setLibraryRetry] = useState(0);
  const [search, setSearch] = useState(browse.search);
  const [category, setCategory] = useState(browse.category);
  const [onlyFavorites, setOnlyFavorites] = useState(browse.onlyFavorites);
  const [visibleLimit, setVisibleLimit] = useState(browse.visibleLimit || FAVORITES_PAGE_LIMIT);
  const [selectedKey, setSelectedKey] = useState(browse.selectedKey);
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    const loaded = storage?.loadInspirationFavorites?.();
    return new Set(Array.isArray(loaded) ? loaded : []);
  });
  const [lightbox, setLightbox] = useState<{ libraryId: string; item: InspirationCase } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<{ key: string; status: 'copied' | 'failed' } | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const mounted = useRef(true);
  const language: Language = t('modeImage') === 'Image' ? 'en' : 'zh';

  const fetchCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError('');
    try {
      const next = await loadCatalog(call);
      if (!mounted.current) return;
      setCatalog(next);
    } catch {
      if (!mounted.current) return;
      setCatalogError(t('inspirationLoadFailed'));
    } finally {
      if (mounted.current) setCatalogLoading(false);
    }
  }, [call, t]);

  useEffect(() => {
    mounted.current = true;
    if (catalogCache) {
      setCatalog(catalogCache);
      setCatalogLoading(false);
    } else {
      void fetchCatalog();
    }
    return () => { mounted.current = false; };
  }, [fetchCatalog]);

  useEffect(() => {
    if (!copyFeedback) return undefined;
    const timer = window.setTimeout(() => setCopyFeedback(null), 2400);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  const effectiveLibraryId = useMemo(() => {
    if (!catalog) return '';
    if (activeLibraryId && catalog.libraries.some((item) => item.id === activeLibraryId)) return activeLibraryId;
    return catalog.libraries[0]?.id ?? '';
  }, [catalog, activeLibraryId]);

  const activeSummary = useMemo(
    () => catalog?.libraries.find((item) => item.id === effectiveLibraryId) ?? null,
    [catalog, effectiveLibraryId],
  );
  const activeLibrary = library && library.id === effectiveLibraryId ? library : null;

  useEffect(() => {
    Object.assign(browse, { libraryId: activeLibraryId, search, category, onlyFavorites, visibleLimit, selectedKey });
  }, [browse, activeLibraryId, search, category, onlyFavorites, visibleLimit, selectedKey]);

  useEffect(() => {
    let cancelled = false;
    if (!effectiveLibraryId) {
      setLibrary(null);
      setLibraryLoading(false);
      setLibraryError('');
      return undefined;
    }
    const cached = libraryCache.get(effectiveLibraryId);
    if (cached) {
      setLibrary(cached);
      setLibraryLoading(false);
      setLibraryError('');
      const first = cached.cases.find((item) => item.featured) ?? cached.cases[0];
      setSelectedKey((current) => (cached.cases.some((item) => item.id === current) ? current : first?.id ?? ''));
      return undefined;
    }
    setLibrary(null);
    setLibraryLoading(true);
    setLibraryError('');
    void loadLibrary(call, effectiveLibraryId)
      .then((next) => {
        if (cancelled || !mounted.current) return;
        setLibrary(next);
        setLibraryLoading(false);
        const first = next.cases.find((item) => item.featured) ?? next.cases[0];
        setSelectedKey((current) => (next.cases.some((item) => item.id === current) ? current : first?.id ?? ''));
      })
      .catch(() => {
        if (cancelled || !mounted.current) return;
        setLibraryLoading(false);
        setLibraryError(t('inspirationLoadFailed'));
      });
    return () => { cancelled = true; };
  }, [effectiveLibraryId, libraryRetry, call, t]);

  // A new filter starts from the first page; restoring a visit keeps what was loaded.
  const changeFilter = (apply: () => void) => {
    apply();
    setVisibleLimit(FAVORITES_PAGE_LIMIT);
  };

  const categories = useMemo(() => {
    if (!activeLibrary) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of activeLibrary.cases) {
      if (seen.has(item.category)) continue;
      seen.add(item.category);
      out.push(item.category);
    }
    return out;
  }, [activeLibrary]);

  const cases = activeLibrary?.cases ?? [];

  const baseFiltered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return cases.filter((item) => {
      if (onlyFavorites && !favorites.has(item.id)) return false;
      if (!query) return true;
      return buildHaystack(item).includes(query);
    });
  }, [cases, search, onlyFavorites, favorites]);

  const matchingCases = useMemo(
    () => (category ? baseFiltered.filter((item) => item.category === category) : baseFiltered),
    [baseFiltered, category],
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of baseFiltered) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    return counts;
  }, [baseFiltered]);

  const visibleCases = matchingCases.slice(0, visibleLimit);

  const visibleGroups = useMemo(() => {
    const groups = new Map<string, InspirationCase[]>();
    for (const item of visibleCases) {
      const bucket = groups.get(item.category);
      if (bucket) bucket.push(item);
      else groups.set(item.category, [item]);
    }
    const ordered = [...categories, ...Array.from(groups.keys()).filter((name) => !categories.includes(name))];
    return ordered.flatMap((name) => {
      const items = groups.get(name);
      return items ? [{ name, items }] : [];
    });
  }, [categories, visibleCases]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCases.length >= matchingCases.length) return undefined;
    if (typeof IntersectionObserver !== 'function') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisibleLimit((value) => value + FAVORITES_PAGE_LIMIT);
      }
    }, { rootMargin: '200px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCases.length, matchingCases.length]);

  const selectedCase = useMemo(
    () => (selectedKey ? cases.find((item) => item.id === selectedKey) ?? null : null),
    [cases, selectedKey],
  );

  const favoriteCount = useMemo(
    () => cases.reduce((count, item) => count + (favorites.has(item.id) ? 1 : 0), 0),
    [cases, favorites],
  );

  const allSources = useMemo(() => {
    const map = new Map<string, InspirationSourceMeta>();
    for (const item of catalog?.libraries ?? []) {
      for (const source of item.sources) map.set(source.id, source);
    }
    return [...map.values()];
  }, [catalog]);

  const lightboxRef = useDialogFocus(lightbox !== null, () => setLightbox(null));

  // A sticky panel taller than its scroller would keep its actions below the fold until the list ends.
  useEffect(() => {
    const panel = inspectorRef.current;
    const scroller = panel?.closest<HTMLElement>('.mc-scroll');
    if (!panel || !scroller) return undefined;
    const fit = () => {
      const padding = Number.parseFloat(window.getComputedStyle(scroller).paddingTop) || 0;
      const room = scroller.clientHeight - padding - 8;
      if (room > 0) panel.style.setProperty('--mc-insp-max', `${room}px`);
    };
    fit();
    if (typeof window.ResizeObserver !== 'function') return undefined;
    const observer = new window.ResizeObserver(fit);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [activeLibrary]);

  useEffect(() => {
    if (inspectorRef.current) inspectorRef.current.scrollTop = 0;
  }, [selectedKey]);

  const toggleFavorite = (key: string) => {
    setFavorites((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      storage?.saveInspirationFavorites?.([...next]);
      return next;
    });
  };

  const copyPrompt = async (key: string, prompt: string) => {
    const ok = await writeClipboard(prompt);
    setCopyFeedback(ok ? { key, status: 'copied' } : { key, status: 'failed' });
  };

  // Remember the scroll position, and put it back once the same list is on screen again.
  const rootRef = useRef<HTMLElement>(null);
  const restoreScroll = useRef(browse.scrollTop);
  useEffect(() => {
    const scroller = rootRef.current?.closest<HTMLElement>('.mc-scroll');
    if (!scroller) return undefined;
    const remember = () => { browse.scrollTop = scroller.scrollTop; };
    scroller.addEventListener('scroll', remember, { passive: true });
    return () => scroller.removeEventListener('scroll', remember);
  }, [browse]);
  useLayoutEffect(() => {
    if (!activeLibrary || !restoreScroll.current) return;
    const scroller = rootRef.current?.closest<HTMLElement>('.mc-scroll');
    if (scroller) scroller.scrollTop = restoreScroll.current;
    restoreScroll.current = 0;
  }, [activeLibrary]);

  const selectLibrary = (id: string) => {
    if (id === effectiveLibraryId) return;
    setActiveLibraryId(id);
    setSearch('');
    setCategory('');
    setOnlyFavorites(false);
    setVisibleLimit(FAVORITES_PAGE_LIMIT);
    setSelectedKey('');
    browse.scrollTop = 0;
    setLibrary(null);
    setLibraryLoading(true);
    setLibraryError('');
    setLightbox(null);
    setCopyFeedback(null);
  };

  const renderContent = activeLibrary ? (
    <>
      <div className="mc-insp-toolbar">
        <label className="mc-insp-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={search}
            onChange={(event) => changeFilter(() => setSearch(event.target.value))}
            placeholder={t('inspirationSearchPlaceholder')}
            aria-label={t('inspirationSearchPlaceholder')}
          />
        </label>
        <button
          type="button"
          className={`mc-insp-fav-filter${onlyFavorites ? ' active' : ''}`}
          aria-pressed={onlyFavorites}
          onClick={() => changeFilter(() => setOnlyFavorites((value) => !value))}
        >
          {onlyFavorites ? '★' : '☆'} {t('inspirationOnlyFavorites')}{favoriteCount > 0 ? ` (${favoriteCount})` : ''}
        </button>
      </div>

      <nav className="mc-insp-catnav" aria-label={t('inspirationCategoryNav')}>
        <button
          type="button"
          className={`mc-insp-chip${category === '' ? ' active' : ''}`}
          onClick={() => changeFilter(() => setCategory(''))}
        >
          <span>{t('inspirationAllCategories')}</span>
          <em>{baseFiltered.length}</em>
        </button>
        {categories.map((name) => {
          const count = categoryCounts.get(name) ?? 0;
          return (
            <button
              key={name}
              type="button"
              disabled={count === 0}
              className={`mc-insp-chip${category === name ? ' active' : ''}`}
              onClick={() => changeFilter(() => setCategory(name))}
            >
              <span>{translateTag(name, language)}</span>
              <em>{count}</em>
            </button>
          );
        })}
      </nav>

      <div className="mc-insp-layout">
        <div className="mc-insp-results">
          <div className="mc-insp-summary">
            <strong>{t('inspirationResults').replace('{n}', String(matchingCases.length))}</strong>
            <span>{t('inspirationSourceCount').replace('{n}', String(activeSummary?.sources.length ?? 0))}</span>
          </div>
          {matchingCases.length === 0 ? (
            <div className="mc-insp-empty">{onlyFavorites ? t('inspirationNoFavorites') : t('inspirationNoResults')}</div>
          ) : (
            <>
              <div className="mc-insp-list">
                {visibleGroups.map((group) => (
                  <section key={group.name} className="mc-insp-group">
                    <h3 className="mc-insp-group-head">
                      <span>{translateTag(group.name, language)}</span>
                      <em>{categoryCounts.get(group.name) ?? group.items.length}</em>
                    </h3>
                    <div className="mc-insp-grid">
                      {group.items.map((item) => {
                        const key = item.id;
                        const selected = key === selectedKey;
                        const favorited = favorites.has(key);
                        const kindLabel = item.type === 'video' ? t('kindVideo') : t('kindImage');
                        const categoryLabel = translateTag(item.category, language);
                        return (
                          <article key={key} className={`mc-insp-card${selected ? ' selected' : ''}`} data-inspiration-id={key}>
                            <div
                              className="mc-insp-visual"
                              role="button"
                              tabIndex={0}
                              aria-label={`${item.name} ${t('inspirationZoomHint')}`}
                              onClick={(event) => {
                                event.currentTarget.focus();
                                setSelectedKey(key);
                                setLightbox({ libraryId: activeLibrary.id, item });
                              }}
                              onKeyDown={(event) => {
                                if (event.key !== 'Enter' && event.key !== ' ') return;
                                event.preventDefault();
                                event.currentTarget.focus();
                                setSelectedKey(key);
                                setLightbox({ libraryId: activeLibrary.id, item });
                              }}
                            >
                              <InspirationMedia libraryId={activeLibrary.id} item={item} t={t} variant="thumbnail" />
                              {item.featured ? <span className="mc-insp-featured">{t('inspirationFeatured')}</span> : null}
                            </div>
                            <button
                              type="button"
                              className={`mc-insp-card-fav${favorited ? ' active' : ''}`}
                              aria-label={`${t(favorited ? 'inspirationFavorited' : 'inspirationFavorite')} ${item.name}`}
                              title={t(favorited ? 'inspirationFavorited' : 'inspirationFavorite')}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleFavorite(key);
                              }}
                            >
                              {favorited ? '★' : '☆'}
                            </button>
                            <div className="mc-insp-card-body">
                              <button
                                type="button"
                                className="mc-insp-card-title"
                                title={item.name}
                                onClick={() => setSelectedKey(key)}
                              >
                                {item.name}
                              </button>
                              <div className="mc-insp-card-source" title={item.source}>{item.source}</div>
                              <div className="mc-insp-card-meta">
                                <span title={`${kindLabel}·${categoryLabel}`}>{kindLabel}·{categoryLabel}</span>
                                <button
                                  type="button"
                                  className="mc-insp-make"
                                  data-action="make-same"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    onUsePrompt(item.prompt, item.type);
                                  }}
                                >
                                  {t('inspirationMakeSame')}
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
              {visibleCases.length < matchingCases.length ? (
                <>
                  <div ref={sentinelRef} className="mc-insp-sentinel" aria-hidden="true" />
                  <div className="mc-insp-more">
                    <button type="button" className="mc-btn" onClick={() => setVisibleLimit((value) => value + FAVORITES_PAGE_LIMIT)}>
                      {t('inspirationLoadMore')}
                    </button>
                  </div>
                </>
              ) : (
                <div className="mc-insp-end-hint">{t('inspirationAllLoaded').replace('{n}', String(matchingCases.length))}</div>
              )}
            </>
          )}
        </div>

        <aside className="mc-insp-inspector" ref={inspectorRef} aria-label={t('inspirationPromptLabel')}>
          {selectedCase === null ? (
            <div className="mc-insp-inspector-empty">{t('inspirationSelectHint')}</div>
          ) : (
            <>
              <div
                className="mc-insp-inspector-image"
                role="button"
                tabIndex={0}
                aria-label={`${selectedCase.name} ${t('inspirationZoomHint')}`}
                onClick={(event) => {
                  event.currentTarget.focus();
                  setLightbox({ libraryId: activeLibrary.id, item: selectedCase });
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  event.currentTarget.focus();
                  setLightbox({ libraryId: activeLibrary.id, item: selectedCase });
                }}
              >
                <InspirationMedia libraryId={activeLibrary.id} item={selectedCase} t={t} variant="thumbnail" alt={selectedCase.imageAlt ?? selectedCase.name} />
                <span className="mc-insp-zoom-hint">{t('inspirationZoomHint')}</span>
              </div>
              <div className="mc-insp-inspector-body">
                <div className="mc-insp-inspector-head">
                  <h2>{selectedCase.name}</h2>
                  <button
                    type="button"
                    className={`mc-insp-inspector-fav${favorites.has(selectedCase.id) ? ' active' : ''}`}
                    aria-label={t(favorites.has(selectedCase.id) ? 'inspirationFavorited' : 'inspirationFavorite')}
                    title={t(favorites.has(selectedCase.id) ? 'inspirationFavorited' : 'inspirationFavorite')}
                    onClick={() => toggleFavorite(selectedCase.id)}
                  >
                    {favorites.has(selectedCase.id) ? '★' : '☆'}
                  </button>
                </div>
                <p className="mc-insp-origin">{selectedCase.author ? `${selectedCase.source} · ${selectedCase.author}` : selectedCase.source}</p>
                {(() => {
                  const source = activeLibrary.sources.find((item) => item.id === selectedCase.sourceId);
                  return source ? (
                    <p className="mc-insp-source-meta">
                      <a href={source.repository} target="_blank" rel="noreferrer">{source.name}</a>
                      <span>{source.license}</span>
                    </p>
                  ) : null;
                })()}
                {selectedCase.additionalAttributions?.length ? (
                  <p className="mc-insp-extra-sources">
                    {t('inspirationAlsoFoundIn')}:
                    {selectedCase.additionalAttributions.map((attribution, index) => (
                      <span key={`${attribution.sourceId}-${index}`}>
                        {attribution.sourceUrl ? (
                          <a href={attribution.sourceUrl} target="_blank" rel="noreferrer">{attribution.source}</a>
                        ) : attribution.source}
                        {attribution.author ? ` (${attribution.author})` : ''}
                        {index < (selectedCase.additionalAttributions?.length ?? 0) - 1 ? ' · ' : ''}
                      </span>
                    ))}
                  </p>
                ) : null}
                <p className="mc-insp-desc">{selectedCase.description}</p>
                <div className="mc-insp-tags">
                  <span>{translateTag(selectedCase.category, language)}</span>
                  {(selectedCase.tags ?? []).slice(0, 4).map((name) => (
                    <span key={name}>{translateTag(name, language)}</span>
                  ))}
                </div>
                <div className="mc-insp-prompt-label">
                  <span>{t('inspirationPromptLabel')}</span>
                  <span>{selectedCase.prompt.length}</span>
                </div>
                <p className="mc-insp-prompt">{selectedCase.prompt}</p>
                <div className="mc-insp-actions">
                  <button
                    type="button"
                    className={selectedCase.sourceUrl ? undefined : 'wide'}
                    onClick={() => void copyPrompt(selectedCase.id, selectedCase.prompt)}
                  >
                    {copyFeedback?.key === selectedCase.id
                      ? (copyFeedback.status === 'copied' ? t('inspirationCopied') : t('inspirationCopyFailed'))
                      : t('inspirationCopy')}
                  </button>
                  {selectedCase.sourceUrl ? (
                    <a
                      className="mc-insp-source-link"
                      href={selectedCase.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('inspirationSource')}
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="primary mc-insp-make-large"
                    data-action="make-same"
                    onClick={() => onUsePrompt(selectedCase.prompt, selectedCase.type)}
                  >
                    {t('inspirationMakeSame')}
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </>
  ) : null;

  return (
    <section className="mc-insp" aria-label={t('modeInspiration')} ref={rootRef}>
      {catalogLoading ? (
        <div className="mc-insp-empty" role="status">{t('inspirationLoading')}</div>
      ) : catalogError ? (
        <div className="mc-insp-empty error" role="alert">
          <p>{catalogError}</p>
          <button type="button" className="mc-btn" onClick={() => void fetchCatalog()}>{t('inspirationRetry')}</button>
        </div>
      ) : catalog === null ? (
        <div className="mc-insp-empty">{t('inspirationLoadFailed')}</div>
      ) : (
        <>
          <div className="mc-insp-sources" role="tablist" aria-label={t('inspirationLibrariesAria')}>
            {catalog.libraries.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={item.id === effectiveLibraryId}
                className={`mc-insp-source${item.id === effectiveLibraryId ? ' active' : ''}`}
                onClick={() => selectLibrary(item.id)}
              >
                {libraryLabel(item, t)}
              </button>
            ))}
          </div>

          {libraryError ? (
            <div className="mc-insp-empty error" role="alert">
              <p>{libraryError}</p>
              <button type="button" className="mc-btn" onClick={() => setLibraryRetry((value) => value + 1)}>{t('inspirationRetry')}</button>
            </div>
          ) : activeLibrary ? (
            renderContent
          ) : (
            <div className="mc-insp-empty" role="status">{t('inspirationLoading')}</div>
          )}

          <footer className="mc-insp-footer">
            <span>{t('inspirationFooterAttribution')}</span>
            {allSources.map((source) => (
              <span key={source.id}>
                <a href={source.repository} target="_blank" rel="noreferrer" title={source.license}>
                  {source.name}
                </a>
                <small> · {source.license}</small>
              </span>
            ))}
          </footer>
        </>
      )}

      {lightbox ? (
        <div
          className="mc-insp-lightbox"
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.item.name}
          onClick={() => setLightbox(null)}
        >
          <div className="mc-insp-lightbox-panel" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="mc-insp-lightbox-close"
              aria-label={t('inspirationClose')}
              title={t('inspirationClose')}
              onClick={() => setLightbox(null)}
            >
              ×
            </button>
            <div className="mc-insp-lightbox-image">
              <InspirationMedia libraryId={lightbox.libraryId} item={lightbox.item} t={t} variant="original" alt={lightbox.item.imageAlt ?? lightbox.item.name} />
            </div>
            <div className="mc-insp-lightbox-caption">{lightbox.item.name}</div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
