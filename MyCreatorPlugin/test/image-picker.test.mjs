import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const picker = await import(pathToFileURL(new URL('../src/client/domain/image-picker.ts', import.meta.url).pathname).href);
const { readImageMetadata } = await import('../src/client/domain/image-processing.ts');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPg0YnQAAABkQC5JxqlggAAAABJRU5ErkJggg==', 'base64');

test('作品候选只保留成功且具有可用图片产物的作品，取首图并按时间倒序', () => {
  const items = [
    {
      id: 'work-multi',
      type: 'image',
      status: 'succeeded',
      prompt: '森林角色',
      model: 'image-01',
      createdAt: 10,
      artifacts: [
        { state: 'available', kind: 'video', url: 'https://example.com/preview.mp4' },
        { state: 'available', kind: 'image', url: 'https://example.com/first.png' },
        { state: 'available', kind: 'image', url: 'https://example.com/second.png' },
      ],
    },
    {
      id: 'work-newer',
      type: 'image',
      status: 'succeeded',
      prompt: '海边日落',
      model: 'image-02',
      createdAt: 20,
      artifacts: [{ state: 'available', kind: 'image', url: 'https://example.com/sunset.png' }],
    },
    {
      id: 'failed',
      type: 'image',
      status: 'failed',
      prompt: '失败作品',
      createdAt: 30,
      artifacts: [{ state: 'available', kind: 'image', url: 'https://example.com/failed.png' }],
    },
    {
      id: 'pending',
      type: 'image',
      status: 'running',
      prompt: '生成中作品',
      createdAt: 40,
      artifacts: [{ state: 'available', kind: 'image', url: 'https://example.com/pending.png' }],
    },
    {
      id: 'video',
      type: 'video',
      status: 'succeeded',
      prompt: '纯视频作品',
      createdAt: 50,
      artifacts: [{ state: 'available', kind: 'video', url: 'https://example.com/video.mp4' }],
    },
    {
      id: 'missing-artifact',
      type: 'image',
      status: 'succeeded',
      prompt: '无产物',
      createdAt: 60,
      artifacts: [],
    },
  ];

  const candidates = picker.pickImageWorkCandidates(items);
  assert.deepEqual(candidates.map((item) => item.url), [
    'https://example.com/sunset.png',
    'https://example.com/first.png',
  ]);
  assert.deepEqual(candidates.map((item) => item.key), ['work:work-newer', 'work:work-multi']);
  assert.equal(candidates[0].source, 'work');
  assert.equal(candidates[0].prompt, '海边日落');
  assert.equal(candidates[0].model, 'image-02');
  assert.equal(candidates[1].name, 'image-01', '作品候选名回退到模型名');
});

test('本地图片读取返回 data URL，并在 FileReader 失败时拒绝', async () => {
  const original = globalThis.FileReader;
  try {
    globalThis.FileReader = class FakeFileReader {
      result = 'data:image/png;base64,AAA';
      onload = null;
      onerror = null;
      onabort = null;

      readAsDataURL() {
        this.onload?.();
      }
    };
    assert.equal(await picker.readImageFileAsDataUrl({}), 'data:image/png;base64,AAA');

    globalThis.FileReader = class FailingFileReader {
      result = null;
      onload = null;
      onerror = null;
      onabort = null;

      readAsDataURL() {
        this.onerror?.();
      }
    };
    await assert.rejects(() => picker.readImageFileAsDataUrl({}), /readImageFailed/);
  } finally {
    if (original === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = original;
  }
});

test('本地候选按字节哈希去重，跨选图订阅保留并在工作区清理时回收', async (t) => {
  const decoder = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    value: async (blob) => ({ ...readImageMetadata(await blob.arrayBuffer()), close() {} }),
  });
  t.after(() => decoder ? Object.defineProperty(globalThis, 'createImageBitmap', decoder) : delete globalThis.createImageBitmap);
  const revoke = t.mock.method(URL, 'revokeObjectURL');
  const create = t.mock.method(URL, 'createObjectURL');
  const pool = picker.createLocalImagePool();
  const openOne = t.mock.fn();
  const closeOne = pool.subscribe(openOne);
  const image = new File([PNG], 'upload.png', { type: 'image/png' });
  const one = await pool.importFile(image);
  assert.equal(one.key, `local:${createHash('sha256').update(PNG).digest('hex')}`);
  assert.equal(one.name, 'upload.png');
  assert.equal(one.source, 'local');
  assert.match(one.url, /^blob:/);
  assert.equal(openOne.mock.callCount(), 1);
  closeOne();

  const openTwo = t.mock.fn();
  const closeTwo = pool.subscribe(openTwo);
  assert.equal(pool.list()[0], one, '新弹窗读取的是工作台已有候选，不是上次局部勾选');
  assert.equal(await pool.importFile(new File([PNG], 'renamed.png')), one, '相同内容只导入一次');
  const sameName = await pool.importFile(new File([PNG, 'a'], 'upload.png', { type: 'image/png' }));
  assert.notEqual(sameName.key, one.key);
  assert.equal(openOne.mock.callCount(), 1);
  assert.equal(openTwo.mock.callCount(), 1);
  assert.equal(create.mock.callCount(), 2);
  assert.equal((await pool.prepare(one.key)).blob, image, '在另一槽位准备时不改写合规图片');
  pool.clear();
  assert.equal(pool.list().length, 0);
  assert.equal(pool.get(one.key), undefined);
  assert.deepEqual(revoke.mock.calls.map((call) => call.arguments[0]), [one.url, sameName.url]);
  await assert.rejects(pool.prepare(one.key), /readImageFailed/);
  closeTwo();
});

test('取消弹窗与清理工作区都不允许迟到的解码创建候选', async (t) => {
  const decoder = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  t.after(() => decoder ? Object.defineProperty(globalThis, 'createImageBitmap', decoder) : delete globalThis.createImageBitmap);
  const create = t.mock.method(URL, 'createObjectURL');
  for (const cancelByScope of [false, true]) {
    let decoding;
    const started = new Promise((resolve) => { decoding = resolve; });
    let finish;
    const deferred = new Promise((resolve) => { finish = resolve; });
    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      value: async () => { decoding(); return deferred; },
    });
    const pool = picker.createLocalImagePool();
    const dialog = new AbortController();
    const pending = pool.importFile(new File([PNG], 'late.png', { type: 'image/png' }), undefined, dialog.signal);
    await started;
    if (cancelByScope) pool.clear();
    else dialog.abort();
    const closed = t.mock.fn();
    finish({ width: 1, height: 1, close: closed });
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(closed.mock.callCount(), 1);
    assert.equal(pool.list().length, 0);
  }
  assert.equal(create.mock.callCount(), 0);
});
