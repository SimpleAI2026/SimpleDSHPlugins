import { createWriteStream, type WriteStream } from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';

export interface BoundedLine {
  text: string;
  truncated: boolean;
  omittedBytes: number;
  originalBytes: number;
}

export interface RawLog {
  append(line: BoundedLine): Promise<void>;
  close(): Promise<void>;
}

export interface LineReaderOptions {
  maxLineBytes?: number;
  redact?: (text: string) => string;
  rawLog?: RawLog;
}

function decodeUtf8(buffer: Buffer): string {
  const fatal = new TextDecoder('utf-8', { fatal: true });
  for (let trim = 0; trim <= Math.min(3, buffer.length); trim += 1) {
    try {
      return fatal.decode(buffer.subarray(0, buffer.length - trim));
    } catch {
      if (trim === 3 || trim === buffer.length) break;
    }
  }
  return buffer.toString('utf8');
}

export async function* readBoundedLines(stream: Readable, options: LineReaderOptions = {}): AsyncGenerator<BoundedLine> {
  const maxLineBytes = options.maxLineBytes ?? 262144;
  if (!Number.isInteger(maxLineBytes) || maxLineBytes < 1) throw new Error('maxLineBytes must be a positive integer');
  let parts: Buffer[] = [];
  let bufferedBytes = 0;
  let omittedBytes = 0;

  const append = (part: Buffer) => {
    const retained = Math.min(part.length, Math.max(0, maxLineBytes - bufferedBytes));
    if (retained > 0) {
      parts.push(part.subarray(0, retained));
      bufferedBytes += retained;
    }
    omittedBytes += part.length - retained;
  };
  const finish = (): BoundedLine => {
    let buffer = Buffer.concat(parts, bufferedBytes);
    let originalBytes = bufferedBytes + omittedBytes;
    if (buffer.length > 0 && buffer[buffer.length - 1] === 13) {
      buffer = buffer.subarray(0, buffer.length - 1);
      originalBytes -= 1;
    }
    const line = {
      text: decodeUtf8(buffer),
      truncated: omittedBytes > 0,
      omittedBytes,
      originalBytes,
    };
    parts = [];
    bufferedBytes = 0;
    omittedBytes = 0;
    return line;
  };

  for await (const value of stream) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array | string);
    let offset = 0;
    while (offset < chunk.length) {
      const newline = chunk.indexOf(10, offset);
      const end = newline === -1 ? chunk.length : newline;
      append(chunk.subarray(offset, end));
      if (newline === -1) break;
      const raw = finish();
      const line = { ...raw, text: options.redact?.(raw.text) ?? raw.text };
      await options.rawLog?.append(line);
      yield line;
      offset = newline + 1;
    }
  }
  if (bufferedBytes > 0 || omittedBytes > 0) {
    const raw = finish();
    const line = { ...raw, text: options.redact?.(raw.text) ?? raw.text };
    await options.rawLog?.append(line);
    yield line;
  }
}

export interface JsonLine {
  line: BoundedLine;
  value: unknown;
  error?: string;
}

export async function* readJsonLines(stream: Readable, options: LineReaderOptions = {}): AsyncGenerator<JsonLine> {
  for await (const line of readBoundedLines(stream, options)) {
    if (!line.text.trim()) continue;
    try {
      yield { line, value: JSON.parse(line.text) };
    } catch (cause) {
      yield {
        line,
        value: {
          type: 'unknown',
          providerType: line.truncated ? 'truncated-json' : 'invalid-json',
          raw: { text: line.text, omittedBytes: line.omittedBytes },
        },
        error: cause instanceof Error ? cause.message : String(cause),
      };
    }
  }
}

export class FileRawLog implements RawLog {
  private readonly stream: WriteStream;
  private readonly maxBytes: number;
  private writtenBytes = 0;
  private droppedBytes = 0;
  private failure: Error | null = null;

  constructor(filePath: string, options: { maxBytes?: number } = {}) {
    this.maxBytes = options.maxBytes ?? 64 * 1024 * 1024;
    this.stream = createWriteStream(filePath, { flags: 'a', mode: 0o600 });
    this.stream.on('error', (cause) => { this.failure = cause; });
  }

  async append(line: BoundedLine): Promise<void> {
    if (this.failure) throw this.failure;
    const payload = line.truncated
      ? JSON.stringify({ type: 'multica.raw-truncated', text: line.text, omittedBytes: line.omittedBytes })
      : line.text;
    const bytes = Buffer.byteLength(payload) + 1;
    if (this.writtenBytes + bytes > this.maxBytes) {
      this.droppedBytes += bytes;
      return;
    }
    this.writtenBytes += bytes;
    if (!this.stream.write(`${payload}\n`)) {
      await new Promise<void>((resolve, reject) => {
        const drain = () => {
          cleanup();
          resolve();
        };
        const error = (cause: Error) => {
          cleanup();
          reject(cause);
        };
        const cleanup = () => {
          this.stream.off('drain', drain);
          this.stream.off('error', error);
        };
        this.stream.once('drain', drain);
        this.stream.once('error', error);
      });
    }
  }

  stats(): { writtenBytes: number; droppedBytes: number } {
    return { writtenBytes: this.writtenBytes, droppedBytes: this.droppedBytes };
  }

  async close(): Promise<void> {
    if (this.stream.destroyed) return;
    await new Promise<void>((resolve, reject) => {
      this.stream.once('error', reject);
      this.stream.once('finish', resolve);
      this.stream.end();
    });
  }
}

export function runLogPath(stateDir: string, runId: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(runId)) throw new Error('Invalid Run ID for raw log');
  return path.join(stateDir, 'run-logs', `${runId}.jsonl`);
}
