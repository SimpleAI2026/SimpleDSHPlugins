/**
 * Scoped novel outline guard adapted from oh-story-dsh native-hooks (MIT).
 * Only intercepts *creating* 正文.md / 正文/第N章… in novel workspaces
 * (has 大纲/, 追踪/ or .novel/). Non-novel workspaces and apply_patch are untouched.
 *
 * 新契约：目标章必须存在唯一的非空壳细纲（去标题与占位后 ≥ 40 字），
 * 且 追踪/state.json 必须存在并通过 v1 schema 校验。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path'
import { tryReadNovelState } from '../novel/store.ts'
import { outlineBodyChars, parseChapterFileName, parseOutlineChapter } from '../novel/schema.ts'

export function isNovelGuardWorkspace(cwd: string): boolean {
  if (!cwd) return false
  const hasDir = (name: string) => {
    try {
      return existsSync(join(cwd, name)) && statSync(join(cwd, name)).isDirectory()
    } catch {
      return false
    }
  }
  return hasDir('大纲') || hasDir('追踪') || hasDir('.novel')
}

const MUTATION_TOOLS = new Set(['write', 'edit', 'str_replace_editor'])

function argumentRecord(args: unknown): Record<string, unknown> | undefined {
  return typeof args === 'object' && args !== null && !Array.isArray(args) ? args as Record<string, unknown> : undefined
}

function mutationPath(name: string, args: unknown): string | undefined {
  const record = argumentRecord(args)
  if (!MUTATION_TOOLS.has(name) || record === undefined) return undefined
  if (name === 'str_replace_editor') {
    if (String(record.command) !== 'create') return undefined
    return typeof record.path === 'string' ? record.path : undefined
  }
  return typeof record.file_path === 'string' ? record.file_path : (typeof record.path === 'string' ? record.path : undefined)
}

function relativeToCwd(cwd: string, rawPath: string): string | null {
  const normCwd = resolve(cwd)
  const candidate = resolve(normCwd, rawPath)
  const rel = relative(normCwd, candidate).replace(/\\/g, '/')
  if (!rel || rel.startsWith('..')) return null
  return rel
}

function targetChapterOf(rel: string): number | null {
  if (rel === '正文.md' || rel.endsWith('/正文.md')) return 1
  if (/^正文\//.test(rel)) {
    const base = rel.split('/')[1] || ''
    const chapter = parseChapterFileName(base)
    if (chapter !== null) return chapter
  }
  return null
}

function readOutlines(cwd: string): Array<{ chapter: number; path: string; name: string }> {
  const dir = join(cwd, '大纲')
  if (!existsSync(dir)) return []
  let entries: string[] = []
  try { entries = readdirSync(dir) } catch { return [] }
  const out: Array<{ chapter: number; path: string; name: string }> = []
  for (const name of entries) {
    const chapter = parseOutlineChapter(name)
    if (chapter === null) continue
    out.push({ chapter, path: `大纲/${name}`, name })
  }
  return out
}

function inspectNovelPreconditions(cwd: string, chapter: number): { ok: true } | { ok: false; reason: string } {
  const matches = readOutlines(cwd).filter((item) => item.chapter === chapter)
  const expected = `大纲/细纲_第${String(chapter).padStart(3, '0')}章.md`
  if (matches.length === 0) {
    return {
      ok: false,
      reason: `MyCreator 大纲守卫：第 ${chapter} 章缺少细纲。请先创建并填写 ${expected}（去标题与占位后不少于 40 字），再新建正文章节。`,
    }
  }
  if (matches.length > 1) {
    return {
      ok: false,
      reason: `MyCreator 大纲守卫：第 ${chapter} 章存在多份细纲，无法确定唯一合同：${matches.map((item) => item.path).join('、')}。请只保留一份。`,
    }
  }
  const outline = matches[0]!
  let chars = 0
  try {
    chars = outlineBodyChars(readFileSync(join(cwd, outline.path), 'utf8'))
  } catch {
    return { ok: false, reason: `MyCreator 大纲守卫：无法读取 ${outline.path}，请确认文件可读且已填写第 ${chapter} 章细纲。` }
  }
  if (chars < 40) {
    return {
      ok: false,
      reason: `MyCreator 大纲守卫：${outline.path} 仍为空壳（去标题与占位后 ${chars} 字 < 40 字），请先补全第 ${chapter} 章细纲。`,
    }
  }
  const state = tryReadNovelState(cwd)
  if (!state.exists) {
    return {
      ok: false,
      reason: 'MyCreator 大纲守卫：缺少 追踪/state.json。请先在小说工作台显式初始化/迁移小说目录，再新建正文章节。',
    }
  }
  if (!state.state) {
    return {
      ok: false,
      reason: `MyCreator 大纲守卫：追踪/state.json 不合法（${state.errors.slice(0, 3).join('；')}）。请修复或通过小说工作台重新初始化后再新建章节。`,
    }
  }
  return { ok: true }
}

/**
 * Pure decision helper (unit-testable).
 * 仅拦截小说工作区里的“新建正文”写工具调用；已有正文编辑、apply_patch、非小说工作区放行。
 */
export function decideOutlineGuard(input: {
  toolName: string
  args: unknown
  cwd?: string
}): { kind: 'allow' } | { kind: 'deny'; reason: string } {
  const cwd = input.cwd
  if (!cwd || !isNovelGuardWorkspace(cwd)) return { kind: 'allow' }
  if (input.toolName === 'apply_patch') return { kind: 'allow' }
  const path = mutationPath(input.toolName, input.args)
  if (!path) return { kind: 'allow' }
  const rel = relativeToCwd(cwd, path)
  if (!rel) return { kind: 'allow' }
  const chapter = targetChapterOf(rel)
  if (chapter === null) return { kind: 'allow' }
  // 已有正文：编辑/覆盖已有章节直接放行（守卫只拦“新建”）。
  if (existsSync(join(cwd, rel))) return { kind: 'allow' }
  const preconditions = inspectNovelPreconditions(cwd, chapter)
  if (!preconditions.ok) return { kind: 'deny', reason: preconditions.reason }
  return { kind: 'allow' }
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
