import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { JimengSelect, type SelectOption } from '../../ui/JimengSelect.tsx';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';

export type InspirationMediaType = 'image' | 'video';

export interface InspirationCase {
  id: string;
  title: string;
  image: string;
  imageAlt: string;
  prompt: string;
  promptPreview: string;
  category: string;
  styles: string[];
  scenes: string[];
  featured: boolean;
  mediaType: InspirationMediaType;
  sourceLabel?: string;
  sourceUrl?: string;
  githubUrl?: string;
}

export interface InspirationSource {
  id: string;
  label: string;
  repository: string;
  version: string;
  updatedAt?: string;
  imageRevision?: string;
  license: string;
  attribution: string;
  categories: string[];
  styles: string[];
  scenes: string[];
  cases: InspirationCase[];
}

export interface InspirationCatalog {
  schemaVersion: 1;
  snapshot: { plugin: string; version: string; repository: string; license: string };
  sources: InspirationSource[];
  total: number;
}

interface Props {
  t: (key: string) => string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  storage: any;
  onUsePrompt: (prompt: string, mediaType: InspirationMediaType) => void;
}

type Language = 'zh' | 'en';

const FAVORITES_PAGE_LIMIT = 60;
let catalogCache: InspirationCatalog | null = null;
let catalogPromise: Promise<InspirationCatalog> | null = null;
const HAYSTACK_CACHE = new WeakMap<InspirationCase, string>();

const TAG_MAP_ZH: Record<string, string> = {
  'Architecture & Spaces': '建筑空间',
  'Brand & Logos': '品牌 Logo',
  'Characters & People': '角色人物',
  'Charts & Infographics': '图表信息图',
  'Documents & Publishing': '文档出版',
  'History & Classical Themes': '历史古典',
  'Illustration & Art': '插画艺术',
  'Other Use Cases': '其他案例',
  'Photography & Realism': '摄影写真',
  'Posters & Typography': '海报排版',
  'Products & E-commerce': '产品电商',
  'Scenes & Storytelling': '场景故事',
  'UI & Interfaces': 'UI 界面',
  '3D': '3D 渲染',
  'Architecture': '建筑空间',
  'Brand': '品牌视觉',
  'Character': '角色人物',
  'Characters': '人物群像',
  'Charts': '图表图解',
  'Classical': '古典艺术',
  'Documents': '文档出版',
  'History': '历史人文',
  'Illustration': '插画手绘',
  'Infographic': '信息图表',
  'Photography': '摄影写真',
  'Poster': '海报封面',
  'Product': '产品设计',
  'Products': '商业产品',
  'Realistic': '写实逼真',
  'Scenes': '场景概念',
  'UI': 'UI 界面',
  'Commerce': '商业电商',
  'Creative': '创意设计',
  'Education': '教育科普',
  'Fashion': '时尚潮流',
  'Food': '美食餐饮',
  'Social': '社媒传播',
  'Story': '故事剧情',
  'Tech': '科技未来',
  'Travel': '旅游出行',
  'Art': '艺术创作',
  'Minimalist': '极简主义',
  'Vintage': '复古胶片',
  'Cyberpunk': '赛博朋克',
  'Anime': '二次元日系',
  'Watercolor': '水彩手绘',
  'Oil Painting': '油画质感',
};

function translateTag(name: string, language: Language): string {
  return language === 'zh' ? TAG_MAP_ZH[name] ?? name : name;
}

function caseKey(sourceId: string, caseId: string): string {
  return `${sourceId}::${caseId}`;
}

function sourceName(source: InspirationSource, t: (key: string) => string): string {
  if (source.id === 'awesome-gpt-image-2') return t('inspirationSourceAwesome');
  if (source.id === 'handraw-style') return t('inspirationSourceHandraw');
  return source.label;
}

function buildHaystack(item: InspirationCase): string {
  const cached = HAYSTACK_CACHE.get(item);
  if (cached !== undefined) return cached;
  const text = [
    item.title,
    item.prompt,
    item.category,
    translateTag(item.category, 'zh'),
    ...item.styles,
    ...item.styles.map((value) => translateTag(value, 'zh')),
    ...item.scenes,
    ...item.scenes.map((value) => translateTag(value, 'zh')),
  ].join('\n').toLowerCase();
  HAYSTACK_CACHE.set(item, text);
  return text;
}

function imageUrl(sourceId: string, caseId: string, attempt: number): string {
  const query = `sourceId=${encodeURIComponent(sourceId)}&caseId=${encodeURIComponent(caseId)}${attempt > 0 ? `&retry=${attempt}` : ''}`;
  const fallback = `/api/mycreator/inspiration-image?${query}`;
  try {
    const base = typeof document !== 'undefined' ? document.baseURI || '' : '';
    if (base && base.endsWith('/')) return new URL(`api/mycreator/inspiration-image?${query}`, base).href;
  } catch {
    /* use absolute fallback */
  }
  return fallback;
}

function isCatalog(value: any): value is InspirationCatalog {
  return Boolean(value)
    && value.schemaVersion === 1
    && Array.isArray(value.sources)
    && value.sources.length > 0
    && value.sources.every((source: any) => Array.isArray(source?.cases) && typeof source?.id === 'string');
}

function validCatalogFromResponse(response: any): InspirationCatalog {
  const candidate = response?.catalog ?? response;
  if (!isCatalog(candidate)) throw new Error('invalid inspiration catalog');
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
  sourceId,
  item,
  t,
  alt,
  className,
}: {
  sourceId: string;
  item: InspirationCase;
  t: (key: string) => string;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const src = imageUrl(sourceId, item.id, attempt);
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
      src={src}
      alt={alt ?? item.imageAlt}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export function InspirationView({ t, call, storage, onUsePrompt }: Props) {
  const [catalog, setCatalog] = useState<InspirationCatalog | null>(() => catalogCache);
  const [loading, setLoading] = useState(() => catalogCache === null);
  const [loadError, setLoadError] = useState('');
  const [activeSourceId, setActiveSourceId] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(FAVORITES_PAGE_LIMIT);
  const [selectedKey, setSelectedKey] = useState('');
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    const loaded = storage?.loadInspirationFavorites?.();
    return new Set(Array.isArray(loaded) ? loaded : []);
  });
  const [lightbox, setLightbox] = useState<{ sourceId: string; item: InspirationCase } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<{ key: string; status: 'copied' | 'failed' } | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const language: Language = t('modeImage') === 'Image' ? 'en' : 'zh';

  const retryLoad = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const next = await loadCatalog(call);
      if (!mounted.current) return;
      setCatalog(next);
    } catch {
      if (!mounted.current) return;
      setLoadError(t('inspirationLoadFailed'));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [call, t]);

  useEffect(() => {
    mounted.current = true;
    if (catalogCache) {
      setCatalog(catalogCache);
      setLoading(false);
      return () => { mounted.current = false; };
    }
    void retryLoad();
    return () => { mounted.current = false; };
  }, [retryLoad]);

  useEffect(() => {
    if (!copyFeedback) return undefined;
    const timer = window.setTimeout(() => setCopyFeedback(null), 2400);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  const source = useMemo(() => (
    catalog?.sources.find((item) => item.id === activeSourceId) ?? catalog?.sources[0] ?? null
  ), [catalog, activeSourceId]);

  useEffect(() => {
    if (!source) {
      setSelectedKey('');
      return;
    }
    setSearch('');
    setCategory('');
    setOnlyFavorites(false);
    setVisibleLimit(FAVORITES_PAGE_LIMIT);
    const first = source.cases.find((item) => item.featured) ?? source.cases[0];
    setSelectedKey(first ? caseKey(source.id, first.id) : '');
  }, [source?.id]);

  useEffect(() => {
    setVisibleLimit(FAVORITES_PAGE_LIMIT);
  }, [search, category, onlyFavorites]);

  const baseFiltered = useMemo(() => {
    if (!source) return [];
    const query = search.trim().toLowerCase();
    return source.cases.filter((item) => {
      if (onlyFavorites && !favorites.has(caseKey(source.id, item.id))) return false;
      if (!query) return true;
      return buildHaystack(item).includes(query);
    });
  }, [source, search, onlyFavorites, favorites]);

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
    if (!source) return [];
    const groups = new Map<string, InspirationCase[]>();
    for (const item of visibleCases) {
      const bucket = groups.get(item.category);
      if (bucket) bucket.push(item);
      else groups.set(item.category, [item]);
    }
    const ordered = [
      ...source.categories,
      ...Array.from(groups.keys()).filter((name) => !source.categories.includes(name)),
    ];
    return ordered.flatMap((name) => {
      const items = groups.get(name);
      return items ? [{ name, items }] : [];
    });
  }, [source, visibleCases]);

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

  const selectedCase = useMemo(() => {
    if (!source || !selectedKey) return null;
    return source.cases.find((item) => caseKey(source.id, item.id) === selectedKey) ?? null;
  }, [source, selectedKey]);

  const favoriteCount = useMemo(() => {
    if (!source) return 0;
    const prefix = `${source.id}::`;
    let count = 0;
    for (const key of favorites) if (key.startsWith(prefix)) count += 1;
    return count;
  }, [favorites, source]);

  const lightboxRef = useDialogFocus(lightbox !== null, () => setLightbox(null));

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

  const selectSource = (id: string) => {
    if (id === source?.id) return;
    setActiveSourceId(id);
    setLightbox(null);
    setCopyFeedback(null);
  };

  const categoryOptions: SelectOption[] = source
    ? [{ value: '', label: t('inspirationAllCategories') }, ...source.categories.map((name) => ({ value: name, label: translateTag(name, language) }))]
    : [];

  return (
    <section className="mc-insp" aria-label={t('modeInspiration')}>
      {loading ? (
        <div className="mc-insp-empty" role="status">{t('inspirationLoading')}</div>
      ) : loadError ? (
        <div className="mc-insp-empty error" role="alert">
          <p>{loadError}</p>
          <button type="button" className="mc-btn" onClick={() => void retryLoad()}>{t('inspirationRetry')}</button>
        </div>
      ) : source === null ? (
        <div className="mc-insp-empty">{t('inspirationLoadFailed')}</div>
      ) : (
        <>
          <div className="mc-insp-sources" role="tablist" aria-label={t('inspirationSourcesAria')}>
            {(catalog?.sources ?? []).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={item.id === source.id}
                className={`mc-insp-source${item.id === source.id ? ' active' : ''}`}
                onClick={() => selectSource(item.id)}
              >
                {sourceName(item, t)}
              </button>
            ))}
          </div>

          <div className="mc-insp-toolbar">
            <label className="mc-insp-search">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('inspirationSearchPlaceholder')}
                aria-label={t('inspirationSearchPlaceholder')}
              />
            </label>
            <button
              type="button"
              className={`mc-insp-fav-filter${onlyFavorites ? ' active' : ''}`}
              aria-pressed={onlyFavorites}
              onClick={() => setOnlyFavorites((value) => !value)}
            >
              {onlyFavorites ? '★' : '☆'} {t('inspirationOnlyFavorites')}{favoriteCount > 0 ? ` (${favoriteCount})` : ''}
            </button>
            <JimengSelect
              label={t('inspirationAllCategories')}
              hideLabel
              value={category}
              options={categoryOptions}
              width={170}
              searchable
              onChange={setCategory}
              ariaLabel={t('inspirationAllCategories')}
            />
          </div>

          <nav className="mc-insp-catnav" aria-label={t('inspirationCategoryNav')}>
            <button
              type="button"
              className={`mc-insp-chip${category === '' ? ' active' : ''}`}
              onClick={() => setCategory('')}
            >
              <span>{t('inspirationAllCategories')}</span>
              <em>{baseFiltered.length}</em>
            </button>
            {source.categories.map((name) => {
              const count = categoryCounts.get(name) ?? 0;
              return (
                <button
                  key={name}
                  type="button"
                  disabled={count === 0}
                  className={`mc-insp-chip${category === name ? ' active' : ''}`}
                  onClick={() => setCategory(name)}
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
                <span>{source.version.slice(0, 8)}</span>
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
                            const key = caseKey(source.id, item.id);
                            const selected = key === selectedKey;
                            const favorited = favorites.has(key);
                            return (
                              <article key={key} className={`mc-insp-card${selected ? ' selected' : ''}`} data-inspiration-id={key}>
                                <div
                                  className="mc-insp-visual"
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`${item.title} ${t('inspirationZoomHint')}`}
                                  onClick={(event) => {
                                    event.currentTarget.focus();
                                    setSelectedKey(key);
                                    setLightbox({ sourceId: source.id, item });
                                  }}
                                  onKeyDown={(event) => {
                                    if (event.key !== 'Enter' && event.key !== ' ') return;
                                    event.preventDefault();
                                    event.currentTarget.focus();
                                    setSelectedKey(key);
                                    setLightbox({ sourceId: source.id, item });
                                  }}
                                >
                                  <InspirationMedia sourceId={source.id} item={item} t={t} />
                                  {item.featured ? <span className="mc-insp-featured">{t('inspirationFeatured')}</span> : null}
                                </div>
                                <button
                                  type="button"
                                  className={`mc-insp-card-fav${favorited ? ' active' : ''}`}
                                  aria-label={`${t(favorited ? 'inspirationFavorited' : 'inspirationFavorite')} ${item.title}`}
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
                                    title={item.title}
                                    onClick={() => setSelectedKey(key)}
                                  >
                                    {item.title}
                                  </button>
                                  <div className="mc-insp-card-meta">
                                    <span>{translateTag(item.category, language)}</span>
                                    <span>{item.mediaType === 'video' ? t('kindVideo') : t('kindImage')}</span>
                                  </div>
                                  <div className="mc-insp-card-foot">
                                    <button
                                      type="button"
                                      className="mc-insp-make"
                                      data-action="make-same"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        onUsePrompt(item.prompt, item.mediaType);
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

            <aside className="mc-insp-inspector" aria-label={t('inspirationPromptLabel')}>
              {selectedCase === null ? (
                <div className="mc-insp-inspector-empty">{t('inspirationSelectHint')}</div>
              ) : (
                <>
                  <div
                    className="mc-insp-inspector-image"
                    role="button"
                    tabIndex={0}
                    aria-label={`${selectedCase.title} ${t('inspirationZoomHint')}`}
                    onClick={(event) => {
                      event.currentTarget.focus();
                      setLightbox({ sourceId: source.id, item: selectedCase });
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      event.currentTarget.focus();
                      setLightbox({ sourceId: source.id, item: selectedCase });
                    }}
                  >
                    <InspirationMedia sourceId={source.id} item={selectedCase} t={t} alt={selectedCase.imageAlt} />
                    <span className="mc-insp-zoom-hint">{t('inspirationZoomHint')}</span>
                  </div>
                  <div className="mc-insp-inspector-body">
                    <div className="mc-insp-inspector-head">
                      <h2>{selectedCase.title}</h2>
                      <button
                        type="button"
                        className={`mc-insp-inspector-fav${favorites.has(caseKey(source.id, selectedCase.id)) ? ' active' : ''}`}
                        aria-label={t(favorites.has(caseKey(source.id, selectedCase.id)) ? 'inspirationFavorited' : 'inspirationFavorite')}
                        title={t(favorites.has(caseKey(source.id, selectedCase.id)) ? 'inspirationFavorited' : 'inspirationFavorite')}
                        onClick={() => toggleFavorite(caseKey(source.id, selectedCase.id))}
                      >
                        {favorites.has(caseKey(source.id, selectedCase.id)) ? '★' : '☆'}
                      </button>
                    </div>
                    {selectedCase.sourceLabel ? <p className="mc-insp-origin">{selectedCase.sourceLabel}</p> : null}
                    <div className="mc-insp-tags">
                      <span>{translateTag(selectedCase.category, language)}</span>
                      {selectedCase.styles.slice(0, 3).map((name) => (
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
                        onClick={() => void copyPrompt(caseKey(source.id, selectedCase.id), selectedCase.prompt)}
                      >
                        {copyFeedback?.key === caseKey(source.id, selectedCase.id)
                          ? (copyFeedback.status === 'copied' ? t('inspirationCopied') : t('inspirationCopyFailed'))
                          : t('inspirationCopy')}
                      </button>
                      {(selectedCase.sourceUrl ?? selectedCase.githubUrl) ? (
                        <a
                          className="mc-insp-source-link"
                          href={selectedCase.sourceUrl ?? selectedCase.githubUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {t('inspirationSource')}
                        </a>
                      ) : <span />}
                      <button
                        type="button"
                        className="primary mc-insp-make-large"
                        data-action="make-same"
                        onClick={() => onUsePrompt(selectedCase.prompt, selectedCase.mediaType)}
                      >
                        {t('inspirationMakeSame')}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </aside>
          </div>

          <footer className="mc-insp-footer">
            <span>{t('inspirationFooterAttribution')}</span>
            {catalog?.snapshot ? (
              <a href={catalog.snapshot.repository} target="_blank" rel="noreferrer">
                {catalog.snapshot.plugin} {catalog.snapshot.version}
              </a>
            ) : null}
            {(catalog?.sources ?? []).map((item) => (
              <a key={item.id} href={item.repository} target="_blank" rel="noreferrer">
                {sourceName(item, t)}
              </a>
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
          aria-label={lightbox.item.title}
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
              <InspirationMedia sourceId={lightbox.sourceId} item={lightbox.item} t={t} alt={lightbox.item.imageAlt} />
            </div>
            <div className="mc-insp-lightbox-caption">{lightbox.item.title}</div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
