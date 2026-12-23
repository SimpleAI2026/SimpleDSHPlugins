export interface CuratedPlugin {
  rank: number;
  name: string;
  id: string;
  feature: string;
  description: string;
  category: string;
  purposes: readonly string[];
  stars: number;
  marketUrl: string;
  repoUrl: string;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export const ALL_CATEGORY = '';
export interface Purpose {
  id: string;
  label: string;
}

/** 统计各分类数量：数量降序，同数量按分类名排序。 */
export function categoryCounts(plugins: readonly CuratedPlugin[]): CategoryCount[] {
  const counts = new Map<string, number>();
  for (const p of plugins) {
    if (!p.category) continue;
    counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'zh-Hans-CN'));
}

export function normalizeMarketQuery(text: string): string {
  return text.trim().toLocaleLowerCase();
}

export function matchesMarketQuery(name: string, description: string, query: string): boolean {
  return !query || normalizeMarketQuery(name).includes(query) || normalizeMarketQuery(description).includes(query);
}

/** 市场分类、用途及名称/简介搜索可叠加；结果按 star 排名升序。 */
export function filterPlugins(
  plugins: readonly CuratedPlugin[],
  options: { category?: string; purpose?: string; query?: string },
): CuratedPlugin[] {
  const category = options.category ?? ALL_CATEGORY;
  const query = normalizeMarketQuery(options.query ?? '');
  return plugins
    .filter((p) => (category === ALL_CATEGORY ? true : p.category === category))
    .filter((p) => !options.purpose || p.purposes.includes(options.purpose))
    .filter((p) => matchesMarketQuery(p.name, p.description, query))
    .sort((a, b) => a.rank - b.rank);
}

/** star 数展示：≥1000 显示为 x.xk（与插件市场一致），否则原样。 */
export function formatStars(stars: number): string {
  if (!Number.isFinite(stars)) return '';
  if (stars < 1000) return String(stars);
  const k = stars / 1000;
  const text = (Math.round(k * 10) / 10).toString();
  return `${text}k`;
}

export function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}
