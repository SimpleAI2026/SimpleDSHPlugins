import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { loadBundled } from './helpers/load-ts.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

describe('preview device catalog', () => {
  it('lists the expected groups in order with only known ids', async () => {
    const m = await loadBundled(path.join(root, 'src/shared/devices.ts'));
    assert.deepEqual(m.PREVIEW_DEVICE_GROUPS.map((g) => g.id), ['responsive', 'mobile', 'foldable', 'tablet-desktop', 'smart-display', 'pc']);
    assert.equal(m.PREVIEW_DEVICES[0].id, 'auto');
    const ids = m.PREVIEW_DEVICES.map((d) => d.id);
    assert.equal(new Set(ids).size, ids.length, 'device ids are unique');
    for (const d of m.PREVIEW_DEVICES) {
      assert.ok(m.PREVIEW_DEVICE_GROUPS.some((g) => g.id === d.group), `${d.id} belongs to a declared group`);
      if (d.id === 'auto') {
        assert.equal(d.frame, 'none');
        assert.equal(d.width, undefined);
      } else {
        assert.ok(d.width > 0 && d.height > 0, `${d.id} has positive logical viewport`);
        assert.notEqual(d.frame, 'none');
      }
    }
    const grouped = m.devicesByGroup();
    assert.equal(grouped.length, m.PREVIEW_DEVICE_GROUPS.length);
    assert.ok(grouped.every(({ devices }) => devices.length > 0));
  });

  it('contains the devices requested for mobile, foldable, tablet, smart display and PC', async () => {
    const m = await loadBundled(path.join(root, 'src/shared/devices.ts'));
    const byLabel = new Map(m.PREVIEW_DEVICES.map((d) => [d.label, d]));
    for (const label of ['iPhone SE', 'iPhone 16', 'iPhone 16 Pro Max', 'Pixel 9', 'Pixel 9 Pro', 'Pixel 10', 'Samsung Galaxy A55']) {
      assert.equal(byLabel.get(label)?.group, 'mobile', label);
    }
    for (const label of ['Pixel 9 Pro Fold', 'Galaxy Z Fold 6']) {
      assert.equal(byLabel.get(label)?.group, 'foldable', label);
    }
    for (const label of ['iPad Mini', 'iPad Pro 13', 'Surface Pro 10']) {
      assert.equal(byLabel.get(label)?.group, 'tablet-desktop', label);
    }
    assert.equal(byLabel.get('Nest Hub Max')?.group, 'smart-display');
    assert.equal(byLabel.get('PC 宽屏')?.group, 'pc');
    assert.equal(byLabel.get('PC 窄屏')?.group, 'pc');
    assert.equal(byLabel.get('iPhone 16').width, 393);
    assert.ok(byLabel.get('PC 窄屏').width < byLabel.get('PC 宽屏').width);
    assert.ok(byLabel.get('iPhone 16 Pro Max').width > byLabel.get('iPhone SE').width);
  });

  it('falls back to auto for unknown or missing device ids', async () => {
    const m = await loadBundled(path.join(root, 'src/shared/devices.ts'));
    assert.equal(m.getPreviewDevice('does-not-exist').id, 'auto');
    assert.equal(m.getPreviewDevice(undefined).id, 'auto');
    assert.equal(m.getPreviewDevice('pc-narrow').id, 'pc-narrow');
    assert.equal(m.isKnownPreviewDevice('pc-narrow'), true);
    assert.equal(m.isKnownPreviewDevice('nope'), false);
  });

  it('computes outer dimensions from bezel, side buttons and attachments for every frame', async () => {
    const m = await loadBundled(path.join(root, 'src/shared/devices.ts'));
    assert.equal(m.getFrameDimensions(m.getPreviewDevice('auto')), null);
    for (const device of m.PREVIEW_DEVICES.filter((d) => d.id !== 'auto')) {
      const spec = m.FRAME_SPECS[device.frame];
      assert.ok(spec, `${device.id} has a frame spec`);
      assert.deepEqual(m.getFrameDimensions(device), {
        width: device.width + spec.bezel.left + spec.bezel.right + spec.side * 2,
        height: device.height + spec.bezel.top + spec.bezel.bottom + spec.base,
      }, device.id);
      const viewport = device.height - spec.safeTop - spec.safeBottom;
      assert.ok(viewport > 0 && viewport + spec.safeTop + spec.safeBottom === device.height, `${device.id} splits the screen height`);
    }
    assert.ok(m.FRAME_SPECS.desktop.bezel.top > m.DESKTOP_TITLEBAR_HEIGHT, 'titlebar fits inside the top bezel');
    assert.ok(m.FRAME_SPECS['smart-display'].base > 0 && m.FRAME_SPECS.surface.base > 0);
  });

  it('gives each kind of device its own frame and safe areas', async () => {
    const m = await loadBundled(path.join(root, 'src/shared/devices.ts'));
    const frameOf = (id) => m.getPreviewDevice(id).frame;
    assert.deepEqual(
      ['iphone-16', 'pixel-9', 'iphone-se', 'ipad-mini', 'surface-pro-10', 'nest-hub-max', 'pc-wide'].map(frameOf),
      ['island', 'punch', 'classic', 'tablet', 'surface', 'smart-display', 'desktop'],
    );
    assert.ok(m.FRAME_SPECS.island.safeTop > 0 && m.FRAME_SPECS.island.safeBottom > 0);
    assert.equal(m.FRAME_SPECS.desktop.safeTop + m.FRAME_SPECS.desktop.safeBottom, 0);
    assert.equal(m.formatDeviceSize(m.getPreviewDevice('iphone-16')), '393 × 852');
    assert.equal(m.formatDeviceSize(m.getPreviewDevice('auto')), '');
  });

  it('fit scale only shrinks, keeps 1:1 when there is room and never returns NaN', async () => {
    const m = await loadBundled(path.join(root, 'src/shared/devices.ts'));
    assert.equal(m.computeFitScale(2000, 2000, 417, 876), 1, 'never enlarges');
    assert.ok(Math.abs(m.computeFitScale(300, 2000, 417, 876) - 300 / 417) < 1e-9, 'shrinks by width');
    assert.ok(Math.abs(m.computeFitScale(2000, 400, 417, 876) - 400 / 876) < 1e-9, 'shrinks by height');
    assert.equal(m.computeFitScale(0, 500, 417, 876), 1);
    assert.equal(m.computeFitScale(500, 0, 417, 876), 1);
    assert.equal(m.computeFitScale(Number.NaN, 500, 417, 876), 1);
    assert.equal(m.computeFitScale(300, 500, 0, 876), 1);
    assert.ok(Number.isFinite(m.computeFitScale(300, 400, 417, 876)));
  });
});

describe('draft title derivation', () => {
  it('uses the first H1, strips closing hashes and falls back to 未命名文章', async () => {
    const m = await loadBundled(path.join(root, 'src/shared/draft-utils.ts'));
    assert.equal(m.deriveDraftTitle('# 我的文章'), '我的文章');
    assert.equal(m.deriveDraftTitle('前言\n\n## 二级\n\n# 真标题 ##\n'), '真标题');
    assert.equal(m.deriveDraftTitle('## 只有二级'), '未命名文章');
    assert.equal(m.deriveDraftTitle(''), '未命名文章');
    assert.equal(m.deriveDraftTitle('正文'), '未命名文章');
  });
});
