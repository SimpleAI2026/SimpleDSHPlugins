import test from 'node:test';
import assert from 'node:assert/strict';
import { columnCount, masonryPositions } from '../src/client/layout.ts';

test('masonry packs top edges in rank order and grows around expanded cards', () => {
  assert.equal(columnCount(571), 1);
  assert.equal(columnCount(572), 2);
  assert.equal(columnCount(864), 3);
  const normal = masonryPositions([80, 200, 80, 80], 2, 280);
  assert.deepEqual(normal, { items: [{ left: 0, top: 0 }, { left: 292, top: 0 }, { left: 0, top: 92 }, { left: 0, top: 184 }], height: 264 });
  const expanded = masonryPositions([220, 200, 80, 80], 2, 280);
  assert.deepEqual(expanded, { items: [{ left: 0, top: 0 }, { left: 292, top: 0 }, { left: 292, top: 212 }, { left: 0, top: 232 }], height: 312 });
  assert.deepEqual(masonryPositions([80, 200], 1, 240), { items: [{ left: 0, top: 0 }, { left: 0, top: 92 }], height: 292 });
});
