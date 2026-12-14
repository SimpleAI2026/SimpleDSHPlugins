/**
 * Narrative view classification for novel workspaces.
 * Contract adapted from oh-story-dsh directory layouts (MIT).
 */
export type NarrativeView = 'outline' | 'settings' | 'body' | 'timeline' | 'other';

export interface ClassifiedFile {
  path: string;
  type: 'file' | 'dir';
  view: NarrativeView;
  label: string;
}

function classifyName(rel: string): { view: NarrativeView; label: string } {
  const norm = rel.replace(/\\/g, '/');
  const base = norm.split('/').pop() || norm;
  if (/大纲/.test(norm) || /outline/i.test(norm)) return { view: 'outline', label: '大纲' };
  if (/正文/.test(norm) || /^第\d+章/.test(base) || base === '正文.md') return { view: 'body', label: '正文' };
  if (/时间线|追踪|timeline/i.test(norm)) return { view: 'timeline', label: '追踪' };
  if (/设定|角色|世界观/.test(norm)) return { view: 'settings', label: '设定' };
  return { view: 'other', label: base };
}

export function classifyFiles(files: Array<{ path: string; type: 'file' | 'dir' }>): ClassifiedFile[] {
  return files.map((f) => {
    const { view, label } = classifyName(f.path);
    return { ...f, view, label };
  });
}

export function groupByView(files: ClassifiedFile[]) {
  const order: NarrativeView[] = ['outline', 'settings', 'body', 'timeline', 'other'];
  const groups: Record<string, ClassifiedFile[]> = {};
  for (const v of order) groups[v] = [];
  for (const f of files) {
    if (f.type !== 'file') continue;
    (groups[f.view] || (groups[f.view] = [])).push(f);
  }
  return order
    .filter((v) => (groups[v] || []).length > 0)
    .map((v) => ({ view: v, files: groups[v] }));
}

export function viewsForKind(kind: string): NarrativeView[] {
  if (kind === 'novel') return ['outline', 'settings', 'body', 'timeline'];
  return ['other'];
}
