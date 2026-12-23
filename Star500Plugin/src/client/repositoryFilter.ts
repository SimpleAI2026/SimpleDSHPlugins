import { matchesMarketQuery, normalizeMarketQuery } from './filter.ts';

export interface Repository {
  id: string;
  rank: number;
  name: string;
  description: string;
  stars: number;
  tags: readonly string[];
  skillCount?: number;
  repoUrl: string;
}

export function repositoryHref(entry: Pick<Repository, 'name' | 'repoUrl'>): string {
  if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\/(?!\.{1,2}$)[A-Za-z0-9_.-]+$/.test(entry.name)) return '';
  return entry.repoUrl === `https://github.com/${entry.name}` ? entry.repoUrl : '';
}

export type TagSelection = { kind: 'all' } | { kind: 'untagged' } | { kind: 'tag'; key: string };
export const ALL_TAGS = { kind: 'all' } as const;
export const UNTAGGED_REPOS = { kind: 'untagged' } as const;

export interface Topic {
  id: string;
  label: string;
  aliases: readonly string[];
}

export interface TagOption {
  key: string;
  label: string;
  count: number;
}

export interface RepositoryIndex {
  repositories: readonly Repository[];
  untagged: readonly Repository[];
  tags: readonly TagOption[];
  byTag: ReadonlyMap<string, { label: string; entries: readonly Repository[] }>;
  searchTerms: ReadonlyMap<string, readonly string[]>;
}

const normalizeTag = (value: string) => value.trim().toLowerCase();

export function indexRepositories(rows: readonly Repository[], topics: readonly Topic[]): RepositoryIndex {
  const topicByAlias = new Map(topics.flatMap((topic) => topic.aliases.map((alias) => [normalizeTag(alias), topic] as const)));
  const searchTerms = new Map(topics.map(({ id, label, aliases }) => [id, [id, label, ...aliases].map(normalizeTag)] as const));
  const repositories = [...rows].sort((a, b) => a.rank - b.rank);
  const untagged: Repository[] = [];
  const byTag = new Map<string, { label: string; entries: Repository[] }>();
  for (const repo of repositories) {
    const keys = new Set<string>();
    let hasRawTags = false;
    for (const tag of repo.tags) {
      const alias = normalizeTag(tag);
      if (!alias) continue;
      hasRawTags = true;
      const topic = topicByAlias.get(alias);
      if (!topic || keys.has(topic.id)) continue;
      const { id: key, label } = topic;
      keys.add(key);
      const existing = byTag.get(key);
      if (existing) existing.entries.push(repo);
      else byTag.set(key, { label, entries: [repo] });
    }
    if (!hasRawTags) untagged.push(repo);
  }
  const tags = [...byTag].map(([key, { label, entries }]) => ({ key, label, count: entries.length }));
  tags.sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { repositories, untagged, tags, byTag, searchTerms };
}

export function searchTagOptions(index: RepositoryIndex, query: string): readonly TagOption[] {
  const value = normalizeTag(query);
  return value ? index.tags.filter(({ key }) => index.searchTerms.get(key)?.some((term) => term.includes(value))) : index.tags;
}

export function filterRepositories(index: RepositoryIndex, tag: TagSelection, query: string): readonly Repository[] {
  const repositories = tag.kind === 'all' ? index.repositories : tag.kind === 'untagged' ? index.untagged : (index.byTag.get(tag.key)?.entries ?? []);
  const value = normalizeMarketQuery(query);
  return value ? repositories.filter((repo) => matchesMarketQuery(repo.name, repo.description, value)) : repositories;
}
