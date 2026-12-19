/**
 * Narrative view classification for novel workspaces.
 * 细化目录契约：设定 / 大纲 / 正文 / 追踪 / 运行产物（.novel）。
 * Contract adapted from oh-story-dsh directory layouts (MIT).
 */
export type NarrativeView = 'settings' | 'outline' | 'body' | 'tracking' | 'runs' | 'other';

export interface ClassifiedFile {
  path: string;
  type: 'file' | 'dir';
  view: NarrativeView;
  label: string;
  readonly?: boolean;
  readonlyReason?: 'projection' | 'state' | 'run_artifact';
}

export const NOVEL_VIEW_ORDER: NarrativeView[] = ['settings', 'outline', 'body', 'tracking', 'runs', 'other'];

const DERIVED_VIEW_PATHS = new Set(['追踪/上下文.md', '追踪/伏笔.md', '追踪/时间线.md']);

export function novelFileReadonly(rel: string): { readonly: boolean; readonlyReason?: 'projection' | 'state' | 'run_artifact' } {
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('.novel/') || norm === '.novel') return { readonly: true, readonlyReason: 'run_artifact' };
  if (norm === '追踪/state.json') return { readonly: true, readonlyReason: 'state' };
  if (DERIVED_VIEW_PATHS.has(norm)) return { readonly: true, readonlyReason: 'projection' };
  return { readonly: false };
}

function classifyName(rel: string): { view: NarrativeView; label: string } {
  const norm = rel.replace(/\\/g, '/');
  const base = norm.split('/').pop() || norm;
  if (norm.startsWith('.novel/')) return { view: 'runs', label: '运行产物' };
  if (/^大纲\//.test(norm) || /大纲/.test(norm) || /outline/i.test(norm)) return { view: 'outline', label: '大纲' };
  if (/^正文\//.test(norm) || norm === '正文.md' || /^第\d+章/.test(base) || base === '正文.md') return { view: 'body', label: '正文' };
  if (/^追踪\//.test(norm) || /时间线|追踪|timeline/i.test(norm)) return { view: 'tracking', label: '追踪' };
  if (/^设定\//.test(norm) || /设定|角色|世界观|人物|参考/.test(norm)) return { view: 'settings', label: '设定' };
  return { view: 'other', label: base };
}

export function classifyFiles(files: Array<{ path: string; type: 'file' | 'dir' }>): ClassifiedFile[] {
  return files.map((f) => {
    const { view, label } = classifyName(f.path);
    const ro = f.type === 'file' ? novelFileReadonly(f.path) : {};
    return { ...f, view, label, ...ro };
  });
}

export function groupByView(files: ClassifiedFile[]) {
  const groups: Record<string, ClassifiedFile[]> = {};
  for (const v of NOVEL_VIEW_ORDER) groups[v] = [];
  for (const f of files) {
    if (f.type !== 'file') continue;
    (groups[f.view] || (groups[f.view] = [])).push(f);
  }
  return NOVEL_VIEW_ORDER
    .filter((v) => (groups[v] || []).length > 0)
    .map((v) => ({ view: v, files: groups[v] }));
}

export function viewsForKind(kind: string): NarrativeView[] {
  if (kind === 'novel') return ['settings', 'outline', 'body', 'tracking', 'runs'];
  return ['other'];
}
