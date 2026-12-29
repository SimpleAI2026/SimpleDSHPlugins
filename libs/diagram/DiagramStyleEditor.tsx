import { useEffect, useId, useState } from 'react';
import { Button, Select } from '../ui/controls.tsx';
import {
  DIAGRAM_FONTS, DIAGRAM_LIMITS, DIAGRAM_PRESETS, normalizeDiagramColor, validateDiagramStyle,
  type DiagramColors, type DiagramPresetId, type DiagramStyle,
} from './themes.ts';

export interface DiagramStyleEditorProps {
  value: DiagramStyle;
  onChange: (value: DiagramStyle) => void;
  disabled?: boolean;
  className?: string;
}

const COLOR_FIELDS: ReadonlyArray<{ key: keyof DiagramColors; label: string }> = [
  { key: 'background', label: '背景色' },
  { key: 'nodeFill', label: '节点填充色' },
  { key: 'nodeBorder', label: '节点边框色' },
  { key: 'text', label: '文字色' },
  { key: 'line', label: '连线色' },
];

function ColorField({ label, value, disabled, onCommit }: {
  label: string; value: string; disabled?: boolean; onCommit: (value: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  useEffect(() => { setDraft(value); setError(''); }, [value]);

  const change = (next: string) => {
    setDraft(next);
    const color = normalizeDiagramColor(next.trim());
    if (!color) {
      setError('请输入 #rgb 或 #rrggbb 格式的颜色');
      return;
    }
    setError('');
    onCommit(color);
  };

  return (
    <div className="dshx-diagram-field">
      <label htmlFor={id}>{label}</label>
      <div className="dshx-diagram-color">
        <input type="color" aria-label={label + '取色器'} value={value} disabled={disabled}
          onChange={(e) => change(e.currentTarget.value)} />
        <input id={id} type="text" value={draft} disabled={disabled} spellCheck={false}
          aria-invalid={Boolean(error) || undefined} aria-describedby={error ? id + '-error' : undefined}
          onChange={(e) => change(e.currentTarget.value)} />
      </div>
      {error ? <div id={id + '-error'} className="dshx-diagram-error" role="alert">{error}</div> : null}
    </div>
  );
}

function NumberField({ label, value, min, max, disabled, onCommit }: {
  label: string; value: number; min: number; max: number; disabled?: boolean; onCommit: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  const [error, setError] = useState('');
  useEffect(() => { setDraft(String(value)); setError(''); }, [value]);
  return (
    <div className="dshx-diagram-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="number" min={min} max={max} step={1} value={draft} disabled={disabled}
        aria-invalid={Boolean(error) || undefined} aria-describedby={error ? id + '-error' : undefined}
        onChange={(e) => {
          const text = e.currentTarget.value;
          setDraft(text);
          const n = Number(text);
          if (text.trim() === '' || !Number.isFinite(n) || n < min || n > max) {
            setError('请输入 ' + min + ' 到 ' + max + ' 之间的数值');
            return;
          }
          setError('');
          onCommit(n);
        }} />
      {error ? <div id={id + '-error'} className="dshx-diagram-error" role="alert">{error}</div> : null}
    </div>
  );
}

/** 受控的图表样式调整面板；不保存任何设置。 */
export function DiagramStyleEditor({ value, onChange, disabled = false, className = '' }: DiagramStyleEditorProps) {
  const [resetKey, setResetKey] = useState(0);
  const checked = validateDiagramStyle(value);
  const resolved = checked.ok ? checked.value : null;

  const reset = () => {
    const next: DiagramStyle = { preset: resolved?.preset ?? 'clean-light' };
    if (resolved?.primaryColor) next.primaryColor = resolved.primaryColor;
    setResetKey((k) => k + 1);
    onChange(next);
  };

  const update = (patch: Partial<DiagramStyle>) => {
    const next = { ...value, ...patch };
    if (validateDiagramStyle(next).ok) onChange(next);
  };

  return (
    <fieldset className={'dshx-diagram-editor' + (className ? ' ' + className : '')} disabled={disabled}>
      <legend>图表样式</legend>
      <Select label="图表主题" value={resolved?.primaryColor ? '__primary__' : (resolved?.preset ?? 'clean-light')}
        disabled={disabled}
        options={[
          ...(Object.keys(DIAGRAM_PRESETS) as DiagramPresetId[]).map((id) => ({ id, label: DIAGRAM_PRESETS[id].label }))
            .map(({ id, label }) => ({ value: id, label })),
          ...(resolved?.primaryColor ? [{ value: '__primary__', label: '跟随主色' }] : []),
        ]}
        onChange={(e) => {
          const next = e.currentTarget.value;
          if (next === '__primary__') return;
          setResetKey((k) => k + 1);
          onChange({ preset: next as DiagramPresetId });
        }} />
      {!resolved ? (
        <div className="dshx-diagram-error" role="alert">{checked.ok ? '' : checked.errors.join('；')}</div>
      ) : (
        <div key={resetKey} className="dshx-diagram-fields">
          {COLOR_FIELDS.map(({ key, label }) => (
            <ColorField key={key} label={label} value={resolved.colors[key]} disabled={disabled}
              onCommit={(color) => update({ colors: { ...value.colors, [key]: color } })} />
          ))}
          <Select label="字体" value={resolved.font} disabled={disabled}
            options={(Object.keys(DIAGRAM_FONTS) as Array<keyof typeof DIAGRAM_FONTS>).map((key) => ({ value: key, label: DIAGRAM_FONTS[key].label }))}
            onChange={(e) => update({ font: e.currentTarget.value as DiagramStyle['font'] })} />
          <NumberField label="字号（px）" value={resolved.fontSize} {...DIAGRAM_LIMITS.fontSize} disabled={disabled}
            onCommit={(fontSize) => update({ fontSize })} />
          <NumberField label="节点圆角（px）" value={resolved.radius} {...DIAGRAM_LIMITS.radius} disabled={disabled}
            onCommit={(radius) => update({ radius })} />
          <Select label="绘制风格" value={resolved.look} disabled={disabled}
            options={[{ value: 'classic', label: '经典' }, { value: 'handDrawn', label: '手绘' }]}
            onChange={(e) => update({ look: e.currentTarget.value as DiagramStyle['look'] })} />
          <Select label="流程图连线" value={resolved.curve} disabled={disabled}
            options={[{ value: 'basis', label: '曲线' }, { value: 'linear', label: '直线' }, { value: 'stepAfter', label: '阶梯' }]}
            onChange={(e) => update({ curve: e.currentTarget.value as DiagramStyle['curve'] })} />
          <Select label="流程图间距" value={resolved.density} disabled={disabled}
            options={[{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'loose', label: '宽松' }]}
            onChange={(e) => update({ density: e.currentTarget.value as DiagramStyle['density'] })} />
        </div>
      )}
      <p className="dshx-diagram-hint">圆角主要作用于流程图和同类图形中的矩形节点；连线和间距设置适用于流程图。</p>
      <div>
        <Button size="sm" onClick={reset} disabled={disabled}>恢复当前预设</Button>
      </div>
    </fieldset>
  );
}
