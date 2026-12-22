import type { MediaDraft } from './drafts.ts';

export type AiImageRole = 'reference' | 'first_frame' | 'last_frame';

export interface AiImageAttachment {
  role: AiImageRole;
  name?: string;
  url: string;
}

export interface AiDispatchAdmission {
  sessionId: string;
  requestId: string;
  label: string;
}

export interface AiDispatchIntent {
  /** 哪个界面发起，离开后返回时据此恢复等待遮罩。 */
  owner?: 'polish' | 'game';
  /** 游戏动作针对的项目目录及其工作区。 */
  project?: string;
  workspace?: string;
  /** 无图片时直接发送的完整文本。 */
  prompt: string;
  /** 有图片时用于「基于 … 提示词优化」的原提示词。 */
  imagePrompt?: string;
  images?: AiImageAttachment[];
  /** 复合动作取消时的自定义提示；缺省使用通用未发送文案。 */
  cancelMessage?: string;
  /** 追加在完整投递文本末尾的动作专属输出约束。 */
  finalInstruction?: string;
  /** 提示词被受理后回传目标会话信息，供发起组件显示输入遮罩与跳转入口。 */
  onAdmitted?: (admission: AiDispatchAdmission) => void;
}

export interface AiDispatchOutcomeCompleted {
  status: 'completed';
  sessionId: string;
  requestId: string;
  text: string;
}

export interface AiDispatchOutcomeIncomplete {
  status: 'incomplete';
  sessionId: string;
  requestId: string;
  reason: string;
  message?: string;
}

export type AiDispatchOutcome =
  | AiDispatchOutcomeCompleted
  | AiDispatchOutcomeIncomplete
  | { status: 'cancelled' }
  | { status: 'busy' };

export const NEW_SESSION_TARGET = '__new__';

export function collectMediaPolishImages(draft: MediaDraft): AiImageAttachment[] {
  const images: AiImageAttachment[] = draft.refs.map((ref) => ({
    role: 'reference',
    name: ref.name,
    url: ref.url,
  }));
  if (draft.frames.first) {
    images.push({ role: 'first_frame', name: draft.frames.first.name, url: draft.frames.first.url });
  }
  if (draft.frames.last) {
    images.push({ role: 'last_frame', name: draft.frames.last.name, url: draft.frames.last.url });
  }
  return images;
}

export function composeAiDispatchPrompt(intent: AiDispatchIntent, imagePaths: string[]): string {
  let text: string;
  if (!intent.images || intent.images.length === 0) {
    text = intent.prompt;
  } else {
    const original = intent.imagePrompt ?? intent.prompt;
    text = `关联图片：${imagePaths.join(',')}，基于 “${original}” 提示词优化`;
  }
  return intent.finalInstruction ? `${text}\n\n${intent.finalInstruction}` : text;
}

export function createDispatchRequestId(): string {
  const cryptoApi = (globalThis as any).crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `mc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
