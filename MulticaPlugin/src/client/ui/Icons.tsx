export type UiIconName = 'inbox' | 'issues' | 'team' | 'plus' | 'close' | 'back' | 'search' | 'refresh' | 'check' | 'chevron' | 'info';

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
  return <svg {...common}><path d="m7 5 5 5-5 5" /></svg>;
}
