export function readWebpDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) return undefined;
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return undefined;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunk = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > buffer.length) return undefined;
    if (chunk === 'VP8X') {
      if (size < 10) return undefined;
      return {
        width: 1 + buffer.readUIntLE(dataStart + 4, 3),
        height: 1 + buffer.readUIntLE(dataStart + 7, 3),
      };
    }
    if (chunk === 'VP8 ') {
      if (size < 10) return undefined;
      if (buffer[dataStart + 3] !== 0x9d || buffer[dataStart + 4] !== 0x01 || buffer[dataStart + 5] !== 0x2a) return undefined;
      const rawWidth = buffer.readUInt16LE(dataStart + 6);
      const rawHeight = buffer.readUInt16LE(dataStart + 8);
      return { width: rawWidth & 0x3fff, height: rawHeight & 0x3fff };
    }
    if (chunk === 'VP8L') {
      if (size < 5 || buffer[dataStart] !== 0x2f) return undefined;
      const bits = buffer.readUInt32LE(dataStart + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    offset = dataEnd + (size & 1);
  }
  return undefined;
}
