/** 拖动调整相邻栏宽度的分隔条；也可用左右方向键。 */
export function Splitter({ width, onResize, min, max, label, side = 'left' }: {
  width: number;
  onResize: (width: number) => void;
  min: number;
  max: number;
  label: string;
  /** 被调整的栏位于分隔条哪一侧。 */
  side?: 'left' | 'right';
}) {
  const clamp = (value: number) => Math.round(Math.min(max, Math.max(min, value)));
  const sign = side === 'left' ? 1 : -1;
  return (
    <div
      className="dshx-splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        const target = event.currentTarget;
        const start = event.clientX;
        target.setPointerCapture(event.pointerId);
        const move = (next: PointerEvent) => onResize(clamp(width + (next.clientX - start) * sign));
        const stop = () => {
          target.removeEventListener('pointermove', move);
          target.removeEventListener('pointerup', stop);
          target.removeEventListener('pointercancel', stop);
        };
        target.addEventListener('pointermove', move);
        target.addEventListener('pointerup', stop);
        target.addEventListener('pointercancel', stop);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        onResize(clamp(width + (event.key === 'ArrowRight' ? 16 : -16) * sign));
      }}
    />
  );
}
