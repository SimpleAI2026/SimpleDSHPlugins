import { existsSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

export function assertPortableRelative(value, label = 'path') {
  if (!value || path.posix.isAbsolute(value) || path.win32.isAbsolute(value)) {
    throw new Error(`${label} must be relative: ${value}`);
  }
  const normalized = path.posix.normalize(value.replaceAll('\\', '/'));
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new Error(`${label} escapes its root: ${value}`);
  }
  return normalized;
}

export function resolveInside(root, relative, label) {
  const portable = assertPortableRelative(relative, label);
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, ...portable.split('/'));
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`${label} escapes its root: ${relative}`);
  }
  if (existsSync(resolved)) {
    const realRoot = realpathSync(resolvedRoot);
    const real = realpathSync(resolved);
    if (real !== realRoot && !real.startsWith(`${realRoot}${path.sep}`)) {
      throw new Error(`${label} resolves outside its root: ${relative}`);
    }
  }
  return resolved;
}

export function walkFiles(root, prefix = '') {
  if (!existsSync(root)) return [];
  const result = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) result.push(...walkFiles(path.join(root, entry.name), relative));
    else if (entry.isFile()) result.push(relative);
  }
  return result.sort();
}
