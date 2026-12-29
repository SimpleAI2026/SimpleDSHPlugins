/** 文件夹选择与 Markdown 列表。选择器用宿主的 directoryPicker 服务（native 弹系统对话框，browse 需插件自己列目录）。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FolderFile, FolderFilesResult, FolderListing, FolderPickResult } from '../shared/contracts.ts';
import { WxError } from './errors.ts';

export interface DirectoryPickerLike {
  capability():
    | { kind: 'native'; pick(signal: AbortSignal): Promise<string | null> }
    | {
      kind: 'browse';
      list(path?: string, signal?: AbortSignal): Promise<{
        path: string;
        crumbs: Array<{ name: string; path: string }>;
        entries: Array<{ name: string; path: string; hidden: boolean }>;
        truncated: boolean;
      }>;
    };
}

const MARKDOWN_RE = /\.(md|markdown)$/i;
export const MAX_FOLDER_FILES = 200;

export async function pickFolder(picker: DirectoryPickerLike | undefined, signal: AbortSignal): Promise<FolderPickResult> {
  const capability = picker?.capability();
  if (capability?.kind === 'native') return { kind: 'native', path: (await capability.pick(signal)) || null };
  return { kind: capability?.kind === 'browse' ? 'browse' : 'unavailable' };
}

export async function browseFolder(picker: DirectoryPickerLike | undefined, target: string | undefined, signal: AbortSignal): Promise<FolderListing> {
  const capability = picker?.capability();
  if (capability?.kind !== 'browse') throw new WxError('HOST_UNSUPPORTED', '当前环境不支持应用内浏览文件夹');
  const listing = await capability.list(target, signal);
  return {
    path: listing.path,
    crumbs: listing.crumbs.map(({ name, path: p }) => ({ name, path: p })),
    entries: listing.entries.filter((entry) => !entry.hidden).map(({ name, path: p }) => ({ name, path: p })),
    truncated: listing.truncated,
  };
}

/** 文件夹内（不含子文件夹）的 Markdown 文件，最近修改的在前。跳过隐藏文件与符号链接。 */
export async function listMarkdownFiles(directory: string): Promise<FolderFilesResult> {
  if (!path.isAbsolute(directory)) throw new WxError('INVALID_INPUT', '文件夹路径必须是绝对路径');
  let real: string;
  let names: string[];
  try {
    real = await fs.realpath(directory);
    const entries = await fs.readdir(real, { withFileTypes: true });
    names = entries.filter((e) => e.isFile() && !e.name.startsWith('.') && MARKDOWN_RE.test(e.name)).map((e) => e.name);
  } catch (cause) {
    throw new WxError('NOT_FOUND', `无法读取文件夹：${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const files: FolderFile[] = [];
  for (const name of names) {
    const filePath = path.join(real, name);
    // 列目录之后被删掉的文件直接忽略。
    const stat = await fs.lstat(filePath).catch(() => null);
    if (stat?.isFile()) files.push({ name, path: filePath, sizeBytes: stat.size, updatedAt: stat.mtime.toISOString() });
  }
  files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
  return { path: real, files: files.slice(0, MAX_FOLDER_FILES), truncated: files.length > MAX_FOLDER_FILES };
}
