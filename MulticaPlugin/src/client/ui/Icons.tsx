export type UiIconName =
  | 'inbox' | 'issues' | 'team' | 'plus' | 'close' | 'back' | 'search' | 'refresh' | 'check' | 'chevron' | 'info'
  | 'chevron-down' | 'send' | 'stop' | 'thinking' | 'tool' | 'copy' | 'expand' | 'more'
  | 'priority-urgent' | 'priority-high' | 'priority-medium' | 'priority-low' | 'priority-none';

export function UiIcon({ name, size = 16 }: { name: UiIconName; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (name === 'inbox') return <svg {...common}><path d="M3 11.5 5.2 4h9.6l2.2 7.5v3.2a1.3 1.3 0 0 1-1.3 1.3H4.3A1.3 1.3 0 0 1 3 14.7Z" /><path d="M3.2 11h3.3l1.2 1.8h4.6l1.2-1.8h3.3" /></svg>;
  if (name === 'issues') return <svg {...common}><rect x="4" y="3" width="12" height="14" rx="2" /><path d="M7 7h6M7 10h6M7 13h3" /></svg>;
  if (name === 'team') return <svg {...common}><circle cx="7" cy="7" r="2.5" /><circle cx="14" cy="8" r="2" /><path d="M2.8 15c.5-2.4 2-3.7 4.2-3.7s3.7 1.3 4.2 3.7M12 12c2.2-.4 3.8.6 4.4 2.8" /></svg>;
  if (name === 'plus') return <svg {...common}><path d="M10 4v12M4 10h12" /></svg>;
  if (name === 'close') return <svg {...common}><path d="m5 5 10 10M15 5 5 15" /></svg>;
  if (name === 'back') return <svg {...common}><path d="m11.5 4-6 6 6 6M6 10h10" /></svg>;
  if (name === 'search') return <svg {...common}><circle cx="8.5" cy="8.5" r="4.5" /><path d="m12 12 4 4" /></svg>;
  if (name === 'refresh') return <svg {...common}><path d="M15.5 7A6 6 0 1 0 16 12M15.5 3.8V7h-3.2" /></svg>;
  if (name === 'check') return <svg {...common}><path d="m4 10 4 4 8-8" /></svg>;
  if (name === 'info') return <svg {...common}><circle cx="10" cy="10" r="7" /><path d="M10 9v5M10 6.2v.2" /></svg>;
  if (name === 'chevron-down') return <svg {...common}><path d="m5 7.5 5 5 5-5" /></svg>;
  if (name === 'send') return <svg {...common}><path d="m3.5 10 13-6-3.2 12-3-4.2-6.8-1.8Z" /><path d="m10.3 11.8 6.2-7.8" /></svg>;
  if (name === 'stop') return <svg {...common}><rect x="5" y="5" width="10" height="10" rx="1.5" /></svg>;
  if (name === 'thinking') return <svg {...common}><circle cx="10" cy="10" r="7" /><path d="M7 10h.2M10 10h.2M13 10h.2" /></svg>;
  if (name === 'tool') return <svg {...common}><path d="M12.5 4a4 4 0 0 0-5 5l-4 4 2.5 2.5 4-4a4 4 0 0 0 5-5l-2.5 2.5-2.5-2.5L12.5 4Z" /></svg>;
  if (name === 'copy') return <svg {...common}><rect x="6.5" y="6.5" width="9" height="10" rx="1.5" /><path d="M13 6V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v8A1.5 1.5 0 0 0 4.5 14H5" /></svg>;
  if (name === 'expand') return <svg {...common}><path d="M11 4h5v5M16 4l-5 5M9 16H4v-5M4 16l5-5" /></svg>;
  if (name === 'more') return <svg {...common}><path d="M4.5 10h.2M10 10h.2M15.5 10h.2" strokeWidth="2.4" /></svg>;
  if (name === 'priority-urgent') return <svg {...common}><path d="M10 3.5 17 16H3L10 3.5Z" /><path d="M10 8v3.5M10 14v.2" /></svg>;
  if (name === 'priority-high') return <svg {...common}><path d="M5 15V10M10 15V5M15 15V3" /></svg>;
  if (name === 'priority-medium') return <svg {...common}><path d="M5 15v-3M10 15V7M15 15V3" /></svg>;
  if (name === 'priority-low') return <svg {...common}><path d="M5 15v-2M10 15v-5M15 15V5" /></svg>;
  if (name === 'priority-none') return <svg {...common}><path d="M4 10h12" /></svg>;
  return <svg {...common}><path d="m7 5 5 5-5 5" /></svg>;
}
