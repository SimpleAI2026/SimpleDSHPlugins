import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { computeFitScale, FRAME_SPECS, getFrameDimensions, type PreviewDevice } from '../shared/devices.ts';

interface PreviewStageProps {
  device: PreviewDevice;
  html: string;
  /** 文章内容根节点（不含设备外壳），用于提取复制用的纯文本。 */
  articleRef: RefObject<HTMLDivElement | null>;
  /** 兼容检查与图表资产区，渲染在设备之外。 */
  children?: ReactNode;
}

interface StageSize {
  width: number;
  height: number;
}

/** 舞台内边距（与 styles.css 的 .wx-stage padding 对应），用于计算可用空间。 */
const STAGE_PADDING = 12;
/** 缩放比例说明占用的高度（含间距）。 */
const CAPTION_HEIGHT = 30;

export function PreviewStage({ device, html, articleRef, children }: PreviewStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<StageSize | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const dims = getFrameDimensions(device);

  if (!dims || !device.width || !device.height || device.frame === 'none') {
    return (
      <div ref={stageRef} className="wx-stage">
        <div
          ref={articleRef}
          className="wx-phone-frame wx-responsive-preview"
          aria-label="公众号自适应宽度预览"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {children}
      </div>
    );
  }

  const spec = FRAME_SPECS[device.frame];
  const availW = size ? Math.max(0, size.width - STAGE_PADDING * 2) : 0;
  const availH = size ? Math.max(0, size.height - STAGE_PADDING * 2 - CAPTION_HEIGHT) : 0;
  const scale = computeFitScale(availW, availH, dims.width, dims.height);
  const percent = Math.round(scale * 100);
  const bodyWidth = device.width + spec.bezel.left + spec.bezel.right;
  const bodyHeight = device.height + spec.bezel.top + spec.bezel.bottom;
  const phone = device.frame === 'island' || device.frame === 'punch' || device.frame === 'foldable' || device.frame === 'classic';

  return (
    <div ref={stageRef} className="wx-stage" data-device={device.id}>
      <div
        className="wx-preview-fit"
        style={{ width: Math.round(dims.width * scale), height: Math.round(dims.height * scale) }}
      >
        <div
          className={`wx-device wx-device-${device.frame}`}
          data-device={device.id}
          style={{ width: dims.width, height: dims.height, transform: `scale(${scale})` }}
        >
          {phone && (
            <div className="wx-device-buttons" aria-hidden="true">
              <span /><span /><span />
            </div>
          )}
          {device.frame === 'tablet' && (
            <div className="wx-device-buttons" aria-hidden="true">
              <span />
            </div>
          )}
          <div
            className="wx-device-body"
            style={{
              left: spec.side,
              width: bodyWidth,
              height: bodyHeight,
              padding: `${spec.bezel.top}px ${spec.bezel.right}px ${spec.bezel.bottom}px ${spec.bezel.left}px`,
            }}
          >
            {device.frame === 'desktop' && (
              <div className="wx-device-titlebar" aria-hidden="true">
                <span /><span /><span />
                <i>文章预览</i>
              </div>
            )}
            {device.frame === 'classic' && (
              <>
                <div className="wx-device-speaker" aria-hidden="true" />
                <div className="wx-device-homebutton" aria-hidden="true" />
              </>
            )}
            {(device.frame === 'tablet' || device.frame === 'surface' || device.frame === 'smart-display') && (
              <div className="wx-device-camera" aria-hidden="true" />
            )}
            <div className="wx-device-screen" style={{ width: device.width, height: device.height }}>
              {spec.safeTop > 0 && (
                <div className="wx-device-statusbar" style={{ height: spec.safeTop }} aria-hidden="true">
                  <span>9:41</span>
                  {device.frame === 'island' && <b className="wx-cutout-island" />}
                  {(device.frame === 'punch' || device.frame === 'foldable') && <b className="wx-cutout-punch" />}
                  <span className="wx-device-indicators"><i className="wx-signal" /><i className="wx-battery" /></span>
                </div>
              )}
              <div className="wx-device-scroll" style={{ height: device.height - spec.safeTop - spec.safeBottom }}>
                <div
                  ref={articleRef}
                  className="wx-article"
                  aria-label={`${device.label} 屏幕宽度预览`}
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              </div>
              {spec.safeBottom > 0 && (
                <div className="wx-device-homearea" style={{ height: spec.safeBottom }} aria-hidden="true">
                  <span className="wx-device-home" />
                </div>
              )}
            </div>
          </div>
          {spec.base > 0 && <div className="wx-device-base" style={{ height: spec.base }} aria-hidden="true" />}
        </div>
      </div>
      {percent < 100 && <div className="wx-device-caption">缩放 {percent}%</div>}
      {children}
    </div>
  );
}
