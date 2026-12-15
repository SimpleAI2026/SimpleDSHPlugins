import { inflateRawSync } from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const UTF8_FLAG = 0x0800;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const MAX_ENTRIES = 4096;

export interface ZipEntryInfo {
  name: string;
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

export interface ZipArchive {
  entries: Map<string, ZipEntryInfo>;
  names: string[];
  read(name: string): Buffer;
}

function fail(message: string): never {
  throw Object.assign(new Error(message), { code: 'inspiration-package-invalid' });
}

function crc32Fallback(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i] ?? 0;
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (~crc) >>> 0;
}

function crc32(buffer: Buffer): number {
  const fn = (globalThis as any).__mycreatorCrc32;
  return typeof fn === 'function' ? fn(buffer) : crc32Fallback(buffer);
}

function safeEntryName(value: string): boolean {
  if (!value || value.includes('\0') || value.includes('\\')) return false;
  if (value.startsWith('/')) return false;
  const parts = value.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function decodeName(bytes: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    fail('invalid utf-8 entry name');
  }
}

function parseCentralDirectory(buffer: Buffer): { entries: ZipEntryInfo[]; centralSize: number; centralOffset: number } {
  if (buffer.length < 22) fail('missing end of central directory');
  let eocdOffset = -1;
  const start = Math.max(0, buffer.length - 22 - 0xffff);
  for (let offset = buffer.length - 22; offset >= start; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== EOCD_SIGNATURE) continue;
    const commentLength = buffer.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === buffer.length) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset < 0) fail('missing end of central directory');

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const centralDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesThisDisk = buffer.readUInt16LE(eocdOffset + 8);
  const entriesTotal = buffer.readUInt16LE(eocdOffset + 10);
  const centralSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (diskNumber !== 0 || centralDisk !== 0 || entriesThisDisk !== entriesTotal) fail('multi-disk zip is not supported');
  if (entriesTotal === 0 || entriesTotal > MAX_ENTRIES) fail('unexpected entry count');
  if (centralOffset > eocdOffset || centralSize > eocdOffset - centralOffset) fail('central directory out of bounds');

  const entries: ZipEntryInfo[] = [];
  let cursor = centralOffset;
  const centralEnd = centralOffset + centralSize;
  for (let index = 0; index < entriesTotal; index += 1) {
    if (cursor + 46 > centralEnd) fail('truncated central directory');
    if (buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) fail('invalid central directory entry');
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const diskStart = buffer.readUInt16LE(cursor + 34);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    if ((flags & ~UTF8_FLAG) !== 0) fail('unsupported zip flags');
    if (method !== 0 && method !== 8) fail('unsupported compression method');
    if (diskStart !== 0) fail('multi-disk entry is not supported');
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) fail('zip64 is not supported');
    if (compressedSize > MAX_ENTRY_BYTES || uncompressedSize > MAX_ENTRY_BYTES) fail('zip entry is too large');
    const nameBytes = buffer.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = decodeName(nameBytes);
    if (!safeEntryName(name)) fail('unsafe zip entry name');
    if (entries.some((entry) => entry.name === name)) fail('duplicate zip entry');
    const next = cursor + 46 + nameLength + extraLength + commentLength;
    if (next > centralEnd) fail('truncated central directory name');
    entries.push({ name, flags, method, crc, compressedSize, uncompressedSize, localHeaderOffset });
    cursor = next;
  }
  if (cursor !== centralEnd) fail('central directory size mismatch');
  return { entries, centralSize, centralOffset };
}

function extractEntry(buffer: Buffer, entry: ZipEntryInfo): Buffer {
  const offset = entry.localHeaderOffset;
  if (offset + 30 > buffer.length) fail('local header out of bounds');
  if (buffer.readUInt32LE(offset) !== LOCAL_SIGNATURE) fail('invalid local header');
  const flags = buffer.readUInt16LE(offset + 6);
  const method = buffer.readUInt16LE(offset + 8);
  const crc = buffer.readUInt32LE(offset + 14);
  const compressedSize = buffer.readUInt32LE(offset + 18);
  const uncompressedSize = buffer.readUInt32LE(offset + 22);
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  if (flags !== entry.flags || method !== entry.method || crc !== entry.crc || compressedSize !== entry.compressedSize || uncompressedSize !== entry.uncompressedSize) {
    fail('local header mismatch');
  }
  const nameBytes = buffer.subarray(offset + 30, offset + 30 + nameLength);
  if (decodeName(nameBytes) !== entry.name) fail('local entry name mismatch');
  const dataStart = offset + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buffer.length) fail('compressed data out of bounds');
  const compressed = buffer.subarray(dataStart, dataEnd);
  let raw: Buffer;
  if (entry.method === 0) {
    raw = Buffer.from(compressed);
  } else {
    try {
      raw = inflateRawSync(compressed, { maxOutputLength: entry.uncompressedSize });
    } catch {
      fail('deflate stream is corrupt');
    }
  }
  if (raw.length !== entry.uncompressedSize) fail('uncompressed size mismatch');
  if (crc32(raw) !== entry.crc) fail('crc mismatch');
  return raw;
}

export function readZipArchive(buffer: Buffer): ZipArchive {
  const parsed = parseCentralDirectory(buffer);
  const entries = new Map<string, ZipEntryInfo>();
  let total = 0;
  for (const entry of parsed.entries) {
    entries.set(entry.name, entry);
    total += entry.uncompressedSize;
  }
  if (total > MAX_TOTAL_BYTES) fail('zip expands beyond the allowed size');
  return {
    entries,
    names: [...entries.keys()],
    read(name: string) {
      const entry = entries.get(name);
      if (!entry) fail(`missing zip entry: ${name}`);
      return extractEntry(buffer, entry);
    },
  };
}
