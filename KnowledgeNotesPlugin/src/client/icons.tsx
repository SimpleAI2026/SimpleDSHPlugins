// 笔记面板专用图标；通用图标用 libs/ui/icons。
const PATHS = {
  files: 'M4 6h5l2 2h9v11H4ZM4 6v13',
  tag: 'M4 12V4h8l8 8-8 8ZM8.5 8.5v.1',
  bookmark: 'M7 4h10v16l-5-4-5 4Z',
  graph: 'M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM11 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 6.5l8 1.2M7 8l3.2 8M16.8 9.6l-4.6 6.8',
  calendar: 'M5 6h14v14H5ZM5 10h14M9 4v4M15 4v4',
  command: 'M9 9h6v6H9ZM9 9H7a2 2 0 1 1 2-2ZM15 9V7a2 2 0 1 1 2 2ZM15 15h2a2 2 0 1 1-2 2ZM9 15v2a2 2 0 1 1-2-2Z',
  stats: 'M5 20V11M12 20V4M19 20v-6',
  'file-plus': 'M13 3H6v18h12V8ZM13 3v5h5M12 11.5v6M9 14.5h6',
  'folder-plus': 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM12 10.5v5M9.5 13h5',
  move: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM9 13h6M13 10.5l2.5 2.5-2.5 2.5',
  collapse: 'M7 10l5-5 5 5M7 19l5-5 5 5',
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
} as const;

export type NoteIconName = keyof typeof PATHS;

export function NoteIcon({ name, size = 16, filled = false }: { name: NoteIconName; size?: number; filled?: boolean }) {
  return (
    <svg className="dshx-icon" width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
