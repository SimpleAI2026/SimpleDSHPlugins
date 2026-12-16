import assert from 'node:assert/strict';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const picker = await import(pathToFileURL(new URL('../src/client/domain/image-picker.ts', import.meta.url).pathname).href);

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

test('本地图片只接受 image 类型且不超过 2 MiB', () => {
  assert.equal(picker.imageUploadIssue({ type: 'image/png', size: 1 }), null);
  assert.equal(picker.imageUploadIssue({ type: 'image/png', size: picker.MAX_INPUT_IMAGE_BYTES }), null);
  assert.equal(picker.imageUploadIssue({ type: 'text/plain', size: 1 }), 'uploadImageOnly');
  assert.equal(picker.imageUploadIssue({ type: '', size: 1 }), 'uploadImageOnly');
  assert.equal(
    picker.imageUploadIssue({ type: 'image/jpeg', size: picker.MAX_INPUT_IMAGE_BYTES + 1 }),
    'uploadTooLarge',
  );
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

test('本地候选 key 在弹窗序号下稳定且保留文件名', () => {
  const candidate = picker.createLocalImageCandidate({ name: 'upload.png' }, 'data:image/png;base64,AAA', 1);
  assert.equal(candidate.key, 'local:1:upload.png');
  assert.equal(candidate.name, 'upload.png');
  assert.equal(candidate.source, 'local');
  assert.equal(candidate.url, 'data:image/png;base64,AAA');
});
