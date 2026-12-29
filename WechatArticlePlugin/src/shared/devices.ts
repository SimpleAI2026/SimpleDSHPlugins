/**
 * 预览设备目录。纯数据与纯函数，Host 不参与校验，Client 用于设备选择器与预览舞台。
 * 视口宽高为 CSS 逻辑像素的预置参考值，集中在此维护。
 */
export type PreviewDeviceGroupId = 'responsive' | 'mobile' | 'foldable' | 'tablet-desktop' | 'smart-display' | 'pc';

export type DeviceFrameKind =
  | 'none'
  | 'island'
  | 'punch'
  | 'classic'
  | 'foldable'
  | 'tablet'
  | 'surface'
  | 'smart-display'
  | 'desktop';

export interface PreviewDevice {
  id: string;
  label: string;
  group: PreviewDeviceGroupId;
  /** CSS 逻辑视口宽度；responsive 无。 */
  width?: number;
  /** CSS 逻辑视口高度（含状态栏与手势条安全区）；responsive 无。 */
  height?: number;
  frame: DeviceFrameKind;
}

export interface PreviewDeviceGroup {
  id: PreviewDeviceGroupId;
  label: string;
}

export const DEFAULT_PREVIEW_DEVICE_ID = 'auto';

export const PREVIEW_DEVICE_GROUPS: readonly PreviewDeviceGroup[] = [
  { id: 'responsive', label: '自适应' },
  { id: 'mobile', label: '移动设备' },
  { id: 'foldable', label: '可折叠设备' },
  { id: 'tablet-desktop', label: '平板电脑和桌面设备' },
  { id: 'smart-display', label: '智能显示屏' },
  { id: 'pc', label: 'PC' },
];

export const PREVIEW_DEVICES: readonly PreviewDevice[] = [
  { id: DEFAULT_PREVIEW_DEVICE_ID, label: '自适应', group: 'responsive', frame: 'none' },

  { id: 'iphone-se', label: 'iPhone SE', group: 'mobile', width: 375, height: 667, frame: 'classic' },
  { id: 'iphone-16', label: 'iPhone 16', group: 'mobile', width: 393, height: 852, frame: 'island' },
  { id: 'iphone-16-pro-max', label: 'iPhone 16 Pro Max', group: 'mobile', width: 440, height: 956, frame: 'island' },
  { id: 'pixel-9', label: 'Pixel 9', group: 'mobile', width: 412, height: 923, frame: 'punch' },
  { id: 'pixel-9-pro', label: 'Pixel 9 Pro', group: 'mobile', width: 427, height: 960, frame: 'punch' },
  { id: 'pixel-10', label: 'Pixel 10', group: 'mobile', width: 412, height: 923, frame: 'punch' },
  { id: 'galaxy-a55', label: 'Samsung Galaxy A55', group: 'mobile', width: 384, height: 854, frame: 'punch' },

  { id: 'pixel-9-pro-fold', label: 'Pixel 9 Pro Fold', group: 'foldable', width: 412, height: 892, frame: 'foldable' },
  { id: 'galaxy-z-fold-6', label: 'Galaxy Z Fold 6', group: 'foldable', width: 412, height: 904, frame: 'foldable' },

  { id: 'ipad-mini', label: 'iPad Mini', group: 'tablet-desktop', width: 744, height: 1133, frame: 'tablet' },
  { id: 'ipad-pro-13', label: 'iPad Pro 13', group: 'tablet-desktop', width: 1032, height: 1376, frame: 'tablet' },
  { id: 'surface-pro-10', label: 'Surface Pro 10', group: 'tablet-desktop', width: 1368, height: 912, frame: 'surface' },

  { id: 'nest-hub-max', label: 'Nest Hub Max', group: 'smart-display', width: 1024, height: 600, frame: 'smart-display' },

  { id: 'pc-wide', label: 'PC 宽屏', group: 'pc', width: 1440, height: 900, frame: 'desktop' },
  { id: 'pc-narrow', label: 'PC 窄屏', group: 'pc', width: 1024, height: 768, frame: 'desktop' },
];

export function isKnownPreviewDevice(id: unknown): id is string {
  return typeof id === 'string' && PREVIEW_DEVICES.some((device) => device.id === id);
}

/** 读取设备；未知或缺失时回落到「自适应」。 */
export function getPreviewDevice(id: string | undefined | null): PreviewDevice {
  return PREVIEW_DEVICES.find((device) => device.id === id) ?? PREVIEW_DEVICES[0]!;
}

export interface FrameDimensions {
  width: number;
  height: number;
}

export interface FrameSpec {
  /** 屏幕四周边框。 */
  bezel: { top: number; right: number; bottom: number; left: number };
  /** 屏幕内的状态栏与手势条高度；正文只在两者之间滚动，不会被开孔或手势条遮住。 */
  safeTop: number;
  safeBottom: number;
  /** 两侧按键伸出机身的宽度。 */
  side: number;
  /** 机身下方附件（底座、键盘接缝）高度。 */
  base: number;
}

const even = (value: number) => ({ top: value, right: value, bottom: value, left: value });

/** 桌面窗口外框的标题栏高度（仅视觉外壳，不属于文章）。 */
export const DESKTOP_TITLEBAR_HEIGHT = 28;

export const FRAME_SPECS: Record<Exclude<DeviceFrameKind, 'none'>, FrameSpec> = {
  island: { bezel: even(12), safeTop: 50, safeBottom: 28, side: 3, base: 0 },
  punch: { bezel: even(11), safeTop: 36, safeBottom: 22, side: 3, base: 0 },
  classic: { bezel: { top: 72, right: 14, bottom: 76, left: 14 }, safeTop: 20, safeBottom: 0, side: 3, base: 0 },
  foldable: { bezel: { top: 10, right: 12, bottom: 10, left: 12 }, safeTop: 36, safeBottom: 22, side: 3, base: 0 },
  tablet: { bezel: even(18), safeTop: 24, safeBottom: 0, side: 3, base: 0 },
  surface: { bezel: even(16), safeTop: 0, safeBottom: 0, side: 0, base: 22 },
  'smart-display': { bezel: even(24), safeTop: 0, safeBottom: 0, side: 0, base: 44 },
  desktop: { bezel: { top: 8 + DESKTOP_TITLEBAR_HEIGHT, right: 8, bottom: 8, left: 8 }, safeTop: 0, safeBottom: 0, side: 0, base: 0 },
};

/** 含外壳与附件的设备外接尺寸；自适应返回 null。 */
export function getFrameDimensions(device: PreviewDevice): FrameDimensions | null {
  if (device.frame === 'none' || !device.width || !device.height) return null;
  const { bezel, side, base } = FRAME_SPECS[device.frame];
  return {
    width: device.width + bezel.left + bezel.right + side * 2,
    height: device.height + bezel.top + bezel.bottom + base,
  };
}

/** 「393 × 852」；自适应返回空串。 */
export function formatDeviceSize(device: PreviewDevice): string {
  return device.width && device.height ? `${device.width} × ${device.height}` : '';
}

/**
 * 计算整机等比缩小比例：只缩不放，最大 1。可用空间或外框尺寸无效时返回 1，避免 NaN。
 */
export function computeFitScale(availW: number, availH: number, frameW: number, frameH: number): number {
  if (!Number.isFinite(availW) || !Number.isFinite(availH) || !Number.isFinite(frameW) || !Number.isFinite(frameH)) return 1;
  if (availW <= 0 || availH <= 0 || frameW <= 0 || frameH <= 0) return 1;
  return Math.min(1, availW / frameW, availH / frameH);
}

/** 按分组列出设备，保持目录顺序。 */
export function devicesByGroup(): Array<{ group: PreviewDeviceGroup; devices: PreviewDevice[] }> {
  return PREVIEW_DEVICE_GROUPS.map((group) => ({
    group,
    devices: PREVIEW_DEVICES.filter((device) => device.group === group.id),
  }));
}
