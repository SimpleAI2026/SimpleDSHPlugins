/** 本插件专用图标（与 libs/ui/icons 同一画法）；放在插件内，避免改动其他插件的产物。 */
const PATHS = {
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  responsive: 'M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4',
  phone: 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3ZM10.5 18h3',
  foldable: 'M5 4h14v16H5ZM12 4v16',
  tablet: 'M6 3h12a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 6 3ZM11 18h2',
  display: 'M3 6h18v11H3ZM8 20h8M12 17v3',
  desktop: 'M3 5h18v14H3ZM3 9h18M6 7h.01M8.500 7h.01',
} as const;

export type PluginIconName = keyof typeof PATHS;

export function PluginIcon({ name, size = 16 }: { name: PluginIconName; size?: number }) {
  return (
    <svg className="dshx-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 2.6 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
