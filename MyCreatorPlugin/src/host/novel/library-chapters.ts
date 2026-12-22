import { basename } from 'node:path';
import { NovelError } from './errors.ts';
import { directPath, FileLimitError, fsCode, readRegular, utf8 } from './library-fs.ts';
import { parseChapterFileName, validateNovelState, type NovelState } from './schema.ts';

const MAX_CHAPTER_BYTES = 2 * 1024 * 1024;
const MAX_METADATA_BYTES = 8 * 1024 * 1024;
const HASH = /^sha256-12:[a-f\d]{12}$/u;

export interface LibraryChapter { chapter: number; title: string }
interface ChapterFile extends LibraryChapter { path: string }

function stateError(): NovelError {
  return new NovelError('novel_state_invalid', '无法核对已提交章节：小说状态无效或无法读取。');
}

/** The current state chooses one exact commit per chapter; neither filenames nor the derived index confer authority. */
export async function committedChapters(root: string, signal?: AbortSignal): Promise<ChapterFile[]> {
  let state: NovelState;
  try {
    const path = directPath(root, '追踪/state.json', 'file');
    const value: unknown = JSON.parse(utf8(await readRegular(path, MAX_METADATA_BYTES, signal)));
    if (!validateNovelState(value).ok) throw stateError();
    state = value as NovelState;
  } catch (error) {
    signal?.throwIfAborted();
    if (fsCode(error) === 'ENOENT') throw new NovelError('novel_state_missing', '缺少小说状态，无法核对已提交章节。');
    throw stateError();
  }

  const entries = [...state.chapter_summaries].sort((a, b) => a.chapter - b.chapter);
  if (!Number.isSafeInteger(state.state_revision) || state.state_revision < entries.length
      || state.last_chapter !== (entries.at(-1)?.chapter ?? 0)) throw stateError();
  const result: ChapterFile[] = [];
  const revisions = new Set<number>();
  for (const { chapter, content_hash: hash, state_revision: revision } of entries) {
    signal?.throwIfAborted();
    if (!Number.isSafeInteger(chapter) || chapter <= 0 || result.at(-1)?.chapter === chapter
        || !revision || !Number.isSafeInteger(revision) || revision < 1 || revision > state.state_revision
        || revisions.has(revision) || !hash || !HASH.test(hash)) throw stateError();
    revisions.add(revision);
    // Matches commit.ts. Prior revisions, staging files, and stray copies are never inspected.
    const id = `c-${String(chapter).padStart(4, '0')}-rev${revision}-${hash.slice('sha256-12:'.length, 'sha256-12:'.length + 8)}`;
    let path: unknown;
    try {
      const file = directPath(root, `.novel/commits/${id}.json`, 'file');
      const record = JSON.parse(utf8(await readRegular(file, MAX_METADATA_BYTES, signal)));
      if (record?.schema_version !== 1 || record.commitId !== id || record.chapter !== chapter
          || record.newRevision !== revision || record.previousRevision !== revision - 1
          || record.contentHash !== hash || typeof record.runId !== 'string' || !record.runId
          || !['draft.md', 'revision.md'].includes(record.acceptedArtifact)) throw new Error('Invalid commit record');
      path = record.chapterPath;
      if (typeof path !== 'string' || /[\\\0]/u.test(path)
          || !(path === '正文.md' || /^正文\/[^/]+\.md$/u.test(path))
          || parseChapterFileName(path) !== chapter) throw new Error('Invalid chapter path');
    } catch (error) {
      signal?.throwIfAborted();
      const code = fsCode(error) === 'ENOENT' ? 'novel_commit_record_missing' : 'novel_commit_record_invalid';
      throw new NovelError(code, `无法核对第 ${chapter} 章的提交记录。`);
    }
    const name = basename(path, '.md');
    const title = /^第\s*\d+\s*章$/u.test(name) || name === '正文' ? `第 ${chapter} 章` : name;
    result.push({ chapter, title, path });
  }
  if (state.state_revision !== 0 && !revisions.has(state.state_revision)) throw stateError();
  return result;
}

export async function readCommittedBody(root: string, item: ChapterFile, signal?: AbortSignal): Promise<string> {
  try {
    const path = directPath(root, item.path, 'file');
    return utf8(await readRegular(path, MAX_CHAPTER_BYTES, signal));
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof FileLimitError) {
      throw new NovelError('novel_chapter_too_large', `第 ${item.chapter} 章超过正文读取上限。`);
    }
    throw new NovelError('novel_chapter_unreadable', `第 ${item.chapter} 章的已提交正文缺失或无法读取。`);
  }
}

export async function committedChapterSummary(root: string, signal?: AbortSignal) {
  const chapters = await committedChapters(root, signal);
  const entries: Array<ChapterFile & { words: number }> = [];
  let totalWords = 0;
  for (const item of chapters) {
    const words = (await readCommittedBody(root, item, signal)).replace(/\s+/gu, '').length;
    totalWords += words;
    entries.push({ ...item, words });
  }
  return { chapters: entries, counts: { chapterCount: chapters.length, totalWords } };
}

export async function countCommittedBody(root: string, signal?: AbortSignal) {
  return (await committedChapterSummary(root, signal)).counts;
}
