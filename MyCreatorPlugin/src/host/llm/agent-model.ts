/**
 * AI 会话派发所用模型与推理等级的目录、偏好校验与会话内应用。
 *
 * 只使用 DSH 已记载的 Host 能力：`ctx.llm.listProviders` / `listModels` /
 * `resolveModelInfo` / `resolveCallConfig`、`ctx.sessionController.resolveAgent`、
 * `Agent.model.current` / `select`。
 *
 * 不调用 `ctx.sessionController.selectModel` 或 `ctx.agentDefaultModel.saveSelection`：
 * 两者会把选择保存为 DSH 全局默认模型，这里只记录目标会话的会话内选择。
 */

export interface AgentModelPreference {
  provider: string;
  model: string;
  reasoningEffort: string;
}

export interface AgentModelEffort {
  id: string;
  name: string;
  description?: string;
}

export interface AgentModelEntry {
  id: string;
  name: string;
  description?: string;
  efforts: AgentModelEffort[];
  defaultEffort?: string;
}

export interface AgentModelGroup {
  id: string;
  name: string;
  models: AgentModelEntry[];
}

export interface AgentModelFailure {
  id: string;
  name: string;
  message: string;
}

export interface AgentModelCatalog {
  available: boolean;
  /** 当前 DSH 是否提供会话模型选择能力；缺失时派发降级为使用会话自身的模型。 */
  applySupported: boolean;
  reason?: string;
  groups: AgentModelGroup[];
  failures: AgentModelFailure[];
  dshDefault?: { provider: string; model: string; reasoningEffort?: string };
}

export interface AgentModelApplication {
  applied: boolean;
  changed: boolean;
  reason?: 'unset' | 'unsupported';
}

function llmService(ctx: any): any {
  return ctx?.get?.('llm') ?? ctx?.llm;
}

function sessionControllerService(ctx: any): any {
  return ctx?.get?.('sessionController') ?? ctx?.sessionController;
}

function describe(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' && code && !message.includes(code) ? `${message}（${code}）` : message;
}

function failure(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 从已归一化的插件配置读取 AI 模型偏好；三个字段都为空表示跟随 DSH 默认。 */
export function agentModelPreference(config: {
  agentProvider?: unknown;
  agentModel?: unknown;
  agentReasoningEffort?: unknown;
} | null | undefined): AgentModelPreference {
  return {
    provider: text(config?.agentProvider),
    model: text(config?.agentModel),
    reasoningEffort: text(config?.agentReasoningEffort),
  };
}

export function agentModelApplySupported(ctx: any): boolean {
  return typeof sessionControllerService(ctx)?.resolveAgent === 'function'
    && typeof llmService(ctx)?.resolveCallConfig === 'function';
}

function readDshDefault(ctx: any): AgentModelCatalog['dshDefault'] | undefined {
  try {
    const selection = ctx?.get?.('agentDefaultModel')?.currentSelection?.();
    if (!selection || typeof selection !== 'object') return undefined;
    const provider = text(selection.provider);
    const model = text(selection.model);
    if (!provider || !model) return undefined;
    const reasoningEffort = text(selection.reasoningEffort);
    return { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) };
  } catch {
    return undefined;
  }
}

function toEfforts(reasoning: any): AgentModelEffort[] {
  if (!Array.isArray(reasoning?.efforts)) return [];
  return reasoning.efforts
    .map((effort: any) => {
      const id = text(effort?.id);
      if (!id) return null;
      const description = text(effort?.description);
      return { id, name: text(effort?.name) || id, ...(description ? { description } : {}) };
    })
    .filter((effort: AgentModelEffort | null): effort is AgentModelEffort => effort !== null);
}

/** 读取当前 DSH 已注册的全部路由及其模型目录（含自定义服务商）；只读，不写任何配置。 */
export async function listAgentModels(ctx: any): Promise<AgentModelCatalog> {
  const applySupported = agentModelApplySupported(ctx);
  const dshDefault = readDshDefault(ctx);
  const unavailable = (reason: string, failures: AgentModelFailure[] = []): AgentModelCatalog => ({
    available: false,
    applySupported,
    reason,
    groups: [],
    failures,
    ...(dshDefault ? { dshDefault } : {}),
  });

  const llm = llmService(ctx);
  if (!llm
    || typeof llm.listProviders !== 'function'
    || typeof llm.listModels !== 'function'
    || typeof llm.resolveModelInfo !== 'function') {
    return unavailable('当前 DSH 环境未提供模型目录能力');
  }

  let providers: unknown;
  try {
    providers = await llm.listProviders();
  } catch (error) {
    return unavailable(`无法读取模型服务商列表：${describe(error)}`);
  }
  // 不按 provider id 过滤：DeepSeek 路由与用户自定义的服务商、模型都列出。
  const routes = (Array.isArray(providers) ? providers : []).filter((provider: any) => text(provider?.id));
  const groups: AgentModelGroup[] = [];
  const failures: AgentModelFailure[] = [];

  for (const route of routes) {
    const id = text(route.id);
    const name = text(route.name) || id;
    try {
      const listed = await llm.listModels(id);
      const models: AgentModelEntry[] = [];
      for (const model of Array.isArray(listed) ? listed : []) {
        const modelId = text(model?.id);
        if (!modelId) continue;
        let reasoning: any;
        try {
          reasoning = (await llm.resolveModelInfo(id, modelId))?.reasoning;
        } catch {
          // 单个模型的能力解析失败：仍列出模型，但不声明推理等级。
          reasoning = undefined;
        }
        const description = text(model?.description);
        const defaultEffort = text(reasoning?.defaultEffort);
        models.push({
          id: modelId,
          name: text(model?.name) || modelId,
          ...(description ? { description } : {}),
          efforts: toEfforts(reasoning),
          ...(defaultEffort ? { defaultEffort } : {}),
        });
      }
      if (models.length > 0) groups.push({ id, name, models });
    } catch (error) {
      failures.push({ id, name, message: describe(error) });
    }
  }

  if (groups.length === 0) {
    return unavailable(
      failures.length > 0 ? '模型目录读取失败' : '当前 DSH 没有可用的模型',
      failures,
    );
  }
  return { available: true, applySupported, groups, failures, ...(dshDefault ? { dshDefault } : {}) };
}

/** 保存前按当前目录校验偏好；不通过时抛出带 code 的错误。 */
export async function assertAgentModelPreference(ctx: any, preference: AgentModelPreference): Promise<void> {
  const { provider, model, reasoningEffort } = preference;
  if (!provider && !model) {
    if (reasoningEffort) throw failure('未选择 AI 模型时不能单独设置推理等级', 'agent_model_incomplete');
    return;
  }
  if (!provider || !model) throw failure('AI 模型的服务商与模型必须同时选择', 'agent_model_incomplete');

  const catalog = await listAgentModels(ctx);
  if (!catalog.available) {
    throw failure(`无法核对模型目录，AI 模型未保存：${catalog.reason || '目录不可用'}`, 'agent_model_catalog_unavailable');
  }
  const group = catalog.groups.find((item) => item.id === provider);
  if (!group) throw failure(`模型服务商 "${provider}" 不在当前模型目录中`, 'agent_model_provider_invalid');
  const entry = group.models.find((item) => item.id === model);
  if (!entry) throw failure(`模型 "${model}" 不属于服务商 "${provider}"`, 'agent_model_invalid');
  if (reasoningEffort && !entry.efforts.some((effort) => effort.id === reasoningEffort)) {
    throw failure(`推理等级 "${reasoningEffort}" 不属于模型 "${model}"`, 'agent_reasoning_effort_invalid');
  }
}

function sameSelection(current: unknown, selection: { provider: string; model: string; reasoningEffort?: string }): boolean {
  if (!current || typeof current !== 'object') return false;
  const recorded = current as { provider?: unknown; model?: unknown; reasoningEffort?: unknown };
  return text(recorded.provider) === selection.provider
    && text(recorded.model) === selection.model
    && text(recorded.reasoningEffort) === (selection.reasoningEffort || '');
}

/**
 * 投递提示词前把目标会话的会话内模型选择设为偏好。
 * - 偏好为空：不触碰会话。
 * - DSH 缺少会话模型选择能力：降级返回，不触碰会话，由调用方继续派发。
 * - 校验失败或会话无法解析：抛出带 code 的错误，调用方 MUST NOT 投递。
 */
export async function applyAgentModel(ctx: any, sessionId: string, preference: AgentModelPreference): Promise<AgentModelApplication> {
  if (!preference.provider || !preference.model) return { applied: false, changed: false, reason: 'unset' };
  if (!agentModelApplySupported(ctx)) return { applied: false, changed: false, reason: 'unsupported' };

  const llm = llmService(ctx);
  const controller = sessionControllerService(ctx);
  const selection = {
    provider: preference.provider,
    model: preference.model,
    ...(preference.reasoningEffort ? { reasoningEffort: preference.reasoningEffort } : {}),
  };

  try {
    await llm.resolveCallConfig({ ...selection });
  } catch (error) {
    throw failure(`AI 模型或推理等级不可用：${describe(error)}`, 'agent_model_unavailable');
  }

  let found: any;
  try {
    found = await controller.resolveAgent(sessionId);
  } catch (error) {
    throw failure(`无法切换会话模型：${describe(error)}`, 'agent_model_session_unavailable');
  }
  const agent = found?.agent;
  if (found?.error || typeof agent?.model?.select !== 'function') {
    throw failure(`无法切换会话模型：${describe(found?.error) || '会话不可用'}`, 'agent_model_session_unavailable');
  }

  const current = typeof agent.model.current === 'function' ? agent.model.current() : undefined;
  if (sameSelection(current, selection)) return { applied: true, changed: false };
  agent.model.select(selection);
  return { applied: true, changed: true };
}
