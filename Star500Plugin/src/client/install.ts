import installData from '../data/install-commands.json';

export interface InstallInfo {
  /** 传给 pluginManager.installBundle 的 spec：优先 npm 预构建包，其次 Release 预构建包，否则 GitHub 源码。 */
  installSpec: string;
  installSource: 'npm' | 'release' | 'github';
  /** 市场页面「安装」区块列出的全部命令原文。 */
  installCommands: string[];
  githubCommand: string;
}

const COMMANDS = (installData as { commands: Record<string, InstallInfo> }).commands;

export function installInfoFor(id: string): InstallInfo | undefined {
  return COMMANDS[id];
}

/** DSH Web Client 上 pluginManager 的 Remote 服务（由 dsh-api-remotes 挂载为 `remote.pluginManager`）。 */
export interface PluginManagerRemote {
  installBundle(
    spec: string,
    options?: { enabled?: boolean; requestId?: string },
  ): Promise<RemoteResult<ChangeResult>>;
}

export interface RemoteResult<T> {
  ok: boolean;
  value?: T;
  error?: { code?: string; message?: string };
}

export interface ChangeResult {
  changed: boolean;
  application: 'applied' | 'restart-required' | 'overridden' | 'failed' | 'cancelled';
  stage?: string;
  target?: string;
  bundle?: string;
  version?: string;
  pendingBuilds?: string[];
  error?: { code?: string; diagnostic?: string };
  packageResult?: { output?: string; kind?: string };
}

export type InstallOutcome =
  | { kind: 'installed'; bundle?: string; version?: string; restartRequired: boolean }
  | { kind: 'failed'; message: string; pendingBuilds?: string[] }
  | { kind: 'cancelled'; message: string }
  | { kind: 'unavailable'; message: string };

const ERROR_TEXT: Record<string, string> = {
  'already-installed': '该插件已经安装',
  'invalid-spec': '安装来源无效',
  'not-bundle': '安装目标不是 DSH 插件组合包',
  'incompatible-version': '与当前 DSH 版本不兼容',
  'unsupported-platform': '不支持当前平台',
  'unexpected-package': '实际安装的包与预期不一致，已回滚',
  'operation-error': '安装过程出错',
};

function clip(text: string, max = 600): string {
  const t = text.trim();
  return t.length > max ? `…${t.slice(-max)}` : t;
}

/** 调用 DSH 的 pluginManager.installBundle 安装，并把结果整理成界面可显示的状态；不会把失败说成成功。 */
export async function runInstall(manager: PluginManagerRemote | undefined, spec: string): Promise<InstallOutcome> {
  if (!manager || typeof manager.installBundle !== 'function') {
    return { kind: 'unavailable', message: '当前环境没有可用的插件安装接口，未执行安装。请复制下面的安装命令手动安装。' };
  }
  let result: RemoteResult<ChangeResult>;
  try {
    const requestId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : undefined;
    result = await manager.installBundle(spec, { enabled: true, ...(requestId ? { requestId } : {}) });
  } catch (err) {
    return { kind: 'failed', message: `安装请求失败：${err instanceof Error ? err.message : String(err)}` };
  }
  if (!result || result.ok !== true || !result.value) {
    const msg = result?.error?.message || result?.error?.code || '未知错误';
    return { kind: 'failed', message: `安装请求失败：${msg}` };
  }
  const v = result.value;
  if (v.application === 'failed') {
    const code = v.error?.code ?? '';
    const parts = [ERROR_TEXT[code] ?? '安装失败'];
    if (code && !ERROR_TEXT[code]) parts.push(`（${code}）`);
    const diag = v.error?.diagnostic || v.packageResult?.output || '';
    const pending = v.pendingBuilds ?? [];
    let message = parts.join('') + (diag ? `：${clip(diag)}` : '');
    if (pending.length > 0) {
      message += `。需要在该 profile 的 pnpm 设置中允许以下构建脚本后重试：${pending.join('、')}`;
    }
    return { kind: 'failed', message, pendingBuilds: pending };
  }
  if (v.application === 'cancelled') {
    return { kind: 'cancelled', message: '安装已取消，未安装。' };
  }
  if (v.application !== 'applied' && v.application !== 'restart-required') {
    return { kind: 'failed', message: '当前配置覆盖了安装变更，插件未生效。' };
  }
  return {
    kind: 'installed',
    bundle: v.bundle,
    version: v.version,
    restartRequired: v.application === 'restart-required',
  };
}
