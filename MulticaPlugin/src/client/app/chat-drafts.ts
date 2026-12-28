import { create } from 'zustand';

export interface ChatDraftState {
  drafts: Record<string, string>;
  setDraft: (workspaceId: string, conversationId: string, value: string) => void;
  clearDraft: (workspaceId: string, conversationId: string) => void;
}

export function chatDraftKey(workspaceId: string, conversationId: string): string {
  return `${workspaceId}:${conversationId}`;
}

export const useChatDraftStore = create<ChatDraftState>((set) => ({
  drafts: {},
  setDraft: (workspaceId, conversationId, value) => set((state) => ({ drafts: { ...state.drafts, [chatDraftKey(workspaceId, conversationId)]: value } })),
  clearDraft: (workspaceId, conversationId) => set((state) => {
    const drafts = { ...state.drafts };
    delete drafts[chatDraftKey(workspaceId, conversationId)];
    return { drafts };
  }),
}));
