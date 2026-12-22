export function PanelIcon(props: { size?: number; active?: boolean }) {
  const size = props && Number.isFinite(props.size) ? props.size : 20;
  const opacity = props?.active ? 1 : 0.85;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: 'block', opacity }}>
      <rect x="2.5" y="3.5" width="19" height="17" rx="4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 9.5l2.5 2.5L8 14.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12.5 14.5h3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="17.5" cy="8.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function ModeIcon({ mode, size = 14 }: { mode: string; size?: number }) {
  const common = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (mode === 'image') {
    return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="M4 17l5-5 4 3.5 3-3 4 4.5" /></svg>;
  }
  if (mode === 'video') {
    return <svg {...common}><rect x="2.5" y="5" width="14" height="14" rx="2.5" /><path d="M16.5 10l5-3v10l-5-3z" /></svg>;
  }
  if (mode === 'inspiration') {
    return <svg {...common}><path d="M12 3l1.9 4.9L19 9.8l-5.1 1.9L12 16.6l-1.9-4.9L5 9.8l5.1-1.9z" /><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></svg>;
  }
  if (mode === 'game') {
    return <svg {...common}><path d="M6 8h12a4 4 0 0 1 3.8 5.2l-.7 2.3A2.5 2.5 0 0 1 18.7 17c-1 0-1.9-.5-2.4-1.4L15 14H9l-1.3 1.6c-.5.9-1.4 1.4-2.4 1.4a2.5 2.5 0 0 1-2.4-1.5l-.7-2.3A4 4 0 0 1 6 8z" /><path d="M8 10.5v3M6.5 12h3" /></svg>;
  }
  return <svg {...common}><path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><path d="M8 7h8M8 11h8M8 15h5" /></svg>;
}

export function RatioBoxIcon({ ratio }: { ratio: string }) {
  let w = 12;
  let h = 12;
  if (ratio === '16:9' || ratio === '21:9') { w = 14; h = 8; }
  else if (ratio === '9:16') { w = 8; h = 14; }
  else if (ratio === '4:3' || ratio === '3:2') { w = 13; h = 10; }
  else if (ratio === '3:4' || ratio === '2:3') { w = 10; h = 13; }
  return (
    <span
      aria-hidden="true"
      className="mc-ratio-box"
      style={{ width: `${w}px`, height: `${h}px` }}
    />
  );
}

export function TrashIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6.5 7l.8 12.2a1 1 0 0 0 1 .8h7.4a1 1 0 0 0 1-.8L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}
