/**
 * Scoped novel outline guard adapted from oh-story-dsh native-hooks (MIT).
 * Only intercepts write/edit when the session cwd has 大纲/ or 追踪/.
 * Never registers a global write interceptor for unrelated workspaces.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function isNovelGuardWorkspace(cwd: string): boolean {
  return existsSync(join(cwd, '大纲')) || existsSync(join(cwd, '追踪'))
}

const MUTATION_TOOLS = new Set(['write', 'edit', 'str_replace_editor', 'apply_patch'])

function argumentRecord(args: unknown): Record<string, unknown> | undefined {
  return typeof args === 'object' && args !== null && !Array.isArray(args) ? args as Record<string, unknown> : undefined
}

function mutationPath(name: string, args: unknown): string | undefined {
  const record = argumentRecord(args)
  if (!MUTATION_TOOLS.has(name) || record === undefined) return undefined
  if (name === 'apply_patch') return undefined
  if (name === 'str_replace_editor') {
    if (!new Set(['create', 'str_replace', 'insert']).has(String(record.command))) return undefined
    return typeof record.path === 'string' ? record.path : undefined
  }
  return typeof record.file_path === 'string' ? record.file_path : (typeof record.path === 'string' ? record.path : undefined)
}

function isNewProsePath(rel: string) {
  const norm = rel.replace(/\\/g, '/')
  if (norm === '正文.md' || norm.endsWith('/正文.md')) return true
  if (/\/正文\/第\d+章/.test('/' + norm) || /^正文\/第\d+章/.test(norm)) return true
  return false
}

function hasUsableOutline(cwd: string) {
  const outlineDir = join(cwd, '大纲')
  if (!existsSync(outlineDir)) return false
  let entries: string[] = []
  try { entries = readdirSync(outlineDir) } catch { return false }
  for (const name of entries) {
    if (!name.endsWith('.md')) continue
    const full = join(outlineDir, name)
    try {
      const text = readFileSync(full, 'utf8')
      const body = text.replace(/^#.+$/gm, '').replace(/由用户触发初始化写入/g, '').trim()
      if (body.length >= 40) return true
    } catch { /* next */ }
  }
  return false
}

function proseAlreadyExists(cwd: string, rel: string) {
  const target = join(cwd, rel)
  return existsSync(target)
}

/**
 * Pure decision helper (unit-testable).
 * Denies *creating* new 正文 files when cwd is a novel guard workspace and 大纲 has no usable content.
 * Edits to existing prose files are allowed. Non-novel workspaces are never intercepted.
 */
export function decideOutlineGuard(input: {
  toolName: string
  args: unknown
  cwd?: string
}): { kind: 'allow' } | { kind: 'deny'; reason: string } {
  const cwd = input.cwd
  if (!cwd || !isNovelGuardWorkspace(cwd)) return { kind: 'allow' }
  const path = mutationPath(input.toolName, input.args)
  if (!path) return { kind: 'allow' }
  const normCwd = cwd.replace(/\\/g, '/').replace(/\/$/, '')
  const rel = path.replace(/\\/g, '/')
  const under = rel.startsWith(normCwd + '/') ? rel.slice(normCwd.length + 1) : rel
  if (!isNewProsePath(under)) return { kind: 'allow' }
  if (proseAlreadyExists(cwd, under) && input.toolName !== 'write') return { kind: 'allow' }
  // write to existing file is an overwrite — still allow; only block brand-new creates
  if (proseAlreadyExists(cwd, under)) return { kind: 'allow' }
  if (hasUsableOutline(cwd)) return { kind: 'allow' }
  return {
    kind: 'deny',
    reason: 'MyCreator 大纲守卫：检测到小说工作区（含 大纲/ 或 追踪/），但大纲尚无可用正文（需非空大纲稿）。请先完善 大纲/ 再新建章节。此守卫仅对该匹配工作区生效，不影响其他模式。',
  }
}

export function registerOutlineGuard(ctx: any) {
  if (typeof ctx?.on !== 'function') {
    ctx.logger?.warn?.('[mycreator] tools/pre-execute hook API unavailable; outline guard not registered')
    return { registered: false, reason: 'no ctx.on' }
  }
  try {
    ctx.on('tools/pre-execute', async (exec: any, next: any) => {
      const cwd = exec?.agent?.session?.header?.cwd
      const decision = decideOutlineGuard({ toolName: exec?.name, args: exec?.arguments, cwd })
      if (decision.kind === 'deny') return { kind: 'deny', reason: decision.reason }
      return next()
    })
    return { registered: true }
  } catch (error: any) {
    ctx.logger?.warn?.('[mycreator] outline guard registration failed: ' + (error?.message || error))
    return { registered: false, reason: error?.message || String(error) }
  }
}
