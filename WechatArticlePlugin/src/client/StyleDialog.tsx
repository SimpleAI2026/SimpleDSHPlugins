import { useRef } from 'react';
import { Button, SegmentedControl } from '../../../libs/ui/controls.tsx';
import { Modal } from '../../../libs/ui/dialog.tsx';
import type { ArticleDraft, DraftStyle, ThemeDescriptor } from '../shared/contracts.ts';
import type { SaveStatus } from './draft-store.ts';

const FONT_SIZES = [13, 14, 15, 16, 17, 18, 20];

interface StyleDialogProps {
  draft: ArticleDraft;
  themes: readonly ThemeDescriptor[];
  status: SaveStatus;
  statusText: string;
  onChange: (patch: Partial<DraftStyle>) => void;
  onRetry: () => void;
  onClose: () => void;
}

export function StyleDialog({ draft, themes, status, statusText, onChange, onRetry, onClose }: StyleDialogProps) {
  const checkedRef = useRef<HTMLInputElement>(null);
  const theme = themes.find((t) => t.id === draft.themeId);
  const primaryColor = draft.themeParams.primaryColor ?? theme?.defaultPrimaryColor ?? '#3f51b5';
  const fontSize = draft.themeParams.fontSize ?? theme?.defaultFontSize ?? 15;

  return (
    <Modal
      title="排版样式"
      onClose={onClose}
      initialFocusRef={checkedRef}
      footer={
        <>
          <button type="button" className="wx-save-status wx-style-status" data-status={status} disabled={status !== 'error' && status !== 'conflict'} onClick={onRetry}>
            {statusText}
          </button>
          <Button variant="primary" onClick={onClose}>完成</Button>
        </>
      }
    >
      <div className="wx-style-dialog">
        {!theme && (
          <div className="wx-theme-warning" role="alert">
            当前草稿保存的主题「{draft.themeId}」不可用，请重新选择主题；原设置在你选择前不会被改写。
          </div>
        )}
        <fieldset className="wx-style-section">
          <legend>主题</legend>
          <div className="wx-theme-cards">
            {themes.map((t) => (
              <label key={t.id} className="wx-theme-card">
                <input
                  ref={t.id === draft.themeId ? checkedRef : undefined}
                  type="radio"
                  name="wx-theme"
                  value={t.id}
                  checked={t.id === draft.themeId}
                  onChange={() =>
                    onChange({
                      themeId: t.id,
                      themeParams: { primaryColor: t.defaultPrimaryColor, fontSize: draft.themeParams.fontSize ?? t.defaultFontSize },
                    })
                  }
                />
                <span className="wx-theme-swatch" style={{ background: t.defaultPrimaryColor }} aria-hidden="true" />
                <span className="wx-theme-text">
                  <span className="wx-theme-name">{t.name}</span>
                  <span className="wx-theme-desc">{t.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="wx-style-section">
          <span className="wx-style-label">正文字号</span>
          <SegmentedControl<string>
            ariaLabel="正文字号"
            size="sm"
            className="wx-size-control"
            value={String(fontSize)}
            onChange={(value) => onChange({ themeParams: { ...draft.themeParams, fontSize: Number(value) } })}
            options={FONT_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
          />
        </div>

        <label className="wx-style-row">
          <span className="wx-style-label">主色</span>
          <span className="wx-color-field">
            <code className="wx-color-value">{primaryColor}</code>
            <input
              type="color"
              className="wx-color"
              aria-label="主题主色"
              value={primaryColor}
              onChange={(e) => onChange({ themeParams: { ...draft.themeParams, primaryColor: e.target.value } })}
            />
          </span>
        </label>

        <label className="wx-style-row">
          <span className="wx-style-label">外链转脚注</span>
          <input
            type="checkbox"
            role="switch"
            className="wx-switch"
            aria-label="外链转脚注"
            checked={draft.linkToFootnote}
            onChange={(e) => onChange({ linkToFootnote: e.target.checked })}
          />
        </label>
      </div>
    </Modal>
  );
}
