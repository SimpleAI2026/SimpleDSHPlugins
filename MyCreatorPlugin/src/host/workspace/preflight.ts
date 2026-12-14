import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface BinaryStatus {
  ok: boolean;
  command?: string;
  version?: string;
  note?: string;
}

export interface PreflightReport {
  checkedAt: number;
  python: BinaryStatus;
  ffmpeg: BinaryStatus;
  ffprobe: BinaryStatus;
  playwright: BinaryStatus;
  wechatide: BinaryStatus;
  gh: BinaryStatus;
  cloudflared: BinaryStatus;
}

let cachedReport: PreflightReport | null = null;
const CACHE_TTL_MS = 60_000;

async function probeBinary(candidates: string[], args: string[], timeoutMs = 2500): Promise<BinaryStatus> {
  for (const cmd of candidates) {
    try {
      const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: timeoutMs });
      const line = `${stdout || ''}\n${stderr || ''}`
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean);
      return { ok: true, command: cmd, version: line ? line.slice(0, 120) : 'available' };
    } catch {
      /* try next candidate */
    }
  }
  return { ok: false };
}

async function probePlaywright(): Promise<BinaryStatus> {
  try {
    const pkg = 'playwright-core';
    await import(pkg);
    return { ok: true, command: 'playwright-core', version: 'installed' };
  } catch {
    return { ok: false, note: '可选依赖 playwright-core 未安装；仍可使用内建浏览器沙箱试玩' };
  }
}

export async function runPreflight({ refresh = false } = {}): Promise<PreflightReport> {
  if (!refresh && cachedReport && Date.now() - cachedReport.checkedAt < CACHE_TTL_MS) {
    return cachedReport;
  }
  const wechatCandidates = ['wechatide', 'cli'];
  if (process.platform === 'darwin' && existsSync('/Applications/wechatwebdevtools.app/Contents/MacOS/cli')) {
    wechatCandidates.push('/Applications/wechatwebdevtools.app/Contents/MacOS/cli');
  }
  const [python, ffmpeg, ffprobe, playwright, wechatide, gh, cloudflared] = await Promise.all([
    probeBinary(['python3', 'python'], ['--version']),
    probeBinary(['ffmpeg'], ['-version']),
    probeBinary(['ffprobe'], ['-version']),
    probePlaywright(),
    probeBinary(wechatCandidates, ['--version']),
    probeBinary(['gh'], ['--version']),
    probeBinary(['cloudflared'], ['--version']),
  ]);
  cachedReport = {
    checkedAt: Date.now(),
    python,
    ffmpeg,
    ffprobe,
    playwright,
    wechatide,
    gh,
    cloudflared,
  };
  return cachedReport;
}
