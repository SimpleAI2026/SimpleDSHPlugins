import { deflateRawSync } from 'node:zlib';

function u16(value) {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value, 0);
  return buffer;
}

function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value >>> 0, 0);
  return buffer;
}

function crc32Fallback(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i] ?? 0;
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (~crc) >>> 0;
}

function crc32(buffer) {
  return typeof globalThis.__mycreatorCrc32 === 'function' ? globalThis.__mycreatorCrc32(buffer) : crc32Fallback(buffer);
}

const UTF8_FLAG = 0x0800;
const FIXED_TIME = 0;
const FIXED_DATE = (1 << 5) | 1;

export function buildZip(entries) {
  const seen = new Set();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = String(entry.name).replace(/\\/g, '/');
    if (!name || name.startsWith('/') || name.split('/').some((part) => part === '..' || part === '.' || part === '') || seen.has(name)) {
      throw new Error(`invalid or duplicate ZIP entry name: ${name}`);
    }
    seen.add(name);
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    if (raw.length > 0x7fffffff) throw new Error(`ZIP entry too large: ${name}`);
    let method = 0;
    let compressed = raw;
    if (entry.compress !== 'store') {
      const candidate = deflateRawSync(raw, { level: 9 });
      if (candidate.length < raw.length || entry.compress === 'deflate') {
        method = 8;
        compressed = candidate;
      }
    }
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(raw);
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(UTF8_FLAG),
      u16(method),
      u16(FIXED_TIME),
      u16(FIXED_DATE),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(nameBytes.length),
      u16(0),
      nameBytes,
      compressed,
    ]);
    const central = Buffer.concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(UTF8_FLAG),
      u16(method),
      u16(FIXED_TIME),
      u16(FIXED_DATE),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(nameBytes.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBytes,
    ]);
    localParts.push(local);
    centralParts.push(central);
    offset += local.length;
  }
  const centralDir = Buffer.concat(centralParts);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...localParts, centralDir, end]);
}
