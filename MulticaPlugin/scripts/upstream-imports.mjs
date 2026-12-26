import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { resolveInside, walkFiles } from './upstream-fs.mjs';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.css']);
const IMPORT_PATTERNS = [
  /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g,
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
];

function matchesExternal(specifier, patterns) {
  return patterns.some((pattern) => {
    if (pattern.endsWith('*')) return specifier.startsWith(pattern.slice(0, -1));
    return specifier === pattern || specifier.startsWith(`${pattern}/`);
  });
}

function aliases(specifier) {
  for (const [prefix, target] of [
    ['@multica/core', 'packages/core'],
    ['@multica/ui', 'packages/ui'],
    ['@multica/views', 'packages/views'],
  ]) {
    if (specifier === prefix) return `${target}/index`;
    if (specifier.startsWith(`${prefix}/`)) return `${target}/${specifier.slice(prefix.length + 1)}`;
  }
  return null;
}

function resolveModule(sourceRoot, from, specifier) {
  const aliased = aliases(specifier);
  let raw;
  if (specifier.startsWith('.')) raw = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier));
  else if (aliased) raw = aliased;
  else return { external: true, specifier };
  const withoutExtension = raw.endsWith('.js') ? raw.slice(0, -3) : raw.endsWith('.jsx') ? raw.slice(0, -4) : raw;
  const candidates = [raw];
  if (!path.posix.extname(raw)) candidates.push(`${raw}.ts`, `${raw}.tsx`, `${raw}.d.ts`, `${raw}/index.ts`, `${raw}/index.tsx`);
  if (withoutExtension !== raw) candidates.push(`${withoutExtension}.ts`, `${withoutExtension}.tsx`);
  for (const candidate of candidates) {
    const resolved = resolveInside(sourceRoot, candidate, 'import');
    if (existsSync(resolved)) return { external: false, source: candidate };
  }
  return { external: false, source: raw, unresolved: true };
}

export function importsOf(sourceRoot, source) {
  if (!SOURCE_EXTENSIONS.has(path.posix.extname(source))) return [];
  const content = readFileSync(resolveInside(sourceRoot, source, 'import source'), 'utf8');
  const imports = new Set();
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(content); match; match = pattern.exec(content)) imports.add(match[1]);
  }
  return [...imports].sort();
}

export function scanUpstreamImports({ sourceRoot, pluginRoot, manifest, allowPlanned }) {
  const errors = [];
  const warnings = [];
  const added = [];
  const files = new Map(manifest.files.map((file) => [file.source, file]));
  const queue = [...new Set(manifest.features.flatMap((feature) => feature.entries))];
  const visited = new Set();
  const seenAdded = new Set();

  while (queue.length > 0) {
    const source = queue.shift();
    if (visited.has(source) || !SOURCE_EXTENSIONS.has(path.posix.extname(source))) continue;
    visited.add(source);
    const mapping = files.get(source);
    if (!mapping) {
      const item = { code: 'unregistered-import', source, message: `Source is not registered: ${source}` };
      if (allowPlanned) warnings.push(item);
      else errors.push(item);
      if (!seenAdded.has(source)) {
        seenAdded.add(source);
        added.push(item);
      }
      if (allowPlanned) continue;
    } else if (mapping.status === 'planned') {
      continue;
    } else if (mapping.mode === 'excluded') {
      continue;
    }
    let imports;
    try {
      const readFromOverlay = mapping?.mode === 'overlay' && mapping.overlay;
      imports = importsOf(readFromOverlay ? pluginRoot : sourceRoot, readFromOverlay ? mapping.overlay : source);
    } catch (cause) {
      errors.push({ code: 'unresolved-import', source, message: cause instanceof Error ? cause.message : String(cause) });
      continue;
    }
    for (const specifier of imports) {
      let resolved;
      try {
        resolved = resolveModule(sourceRoot, source, specifier);
      } catch (cause) {
        errors.push({ code: 'unsafe-path', source, message: cause instanceof Error ? cause.message : String(cause) });
        continue;
      }
      if (resolved.external) {
        if (!matchesExternal(specifier, manifest.externalDependencies)) {
          const item = { code: 'undeclared-dependency', source, message: `${source} imports undeclared package ${specifier}` };
          if (allowPlanned) warnings.push(item);
          else errors.push(item);
        }
        continue;
      }
      if (resolved.unresolved || !existsSync(resolveInside(sourceRoot, resolved.source, 'import'))) {
        errors.push({ code: 'unresolved-import', source, message: `${source} imports missing ${specifier}` });
        continue;
      }
      if (!visited.has(resolved.source)) queue.push(resolved.source);
    }
  }

  const registeredClientFiles = new Set([
    ...manifest.clientSupportFiles,
    ...manifest.features.flatMap((feature) => feature.pluginEntries),
  ]);
  for (const relative of walkFiles(path.join(pluginRoot, 'src/client'), 'src/client')) {
    if (!/\.(ts|tsx)$/.test(relative)) continue;
    if (!registeredClientFiles.has(relative)) {
      errors.push({ code: 'unregistered-client-file', path: relative, message: `Client file lacks a feature mapping or support registration: ${relative}` });
    }
  }
  return { errors, warnings, added };
}
