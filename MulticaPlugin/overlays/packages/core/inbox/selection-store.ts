import { create } from 'zustand';

interface InboxSelectionState {
  selectedByWorkspace: Record<string, string | null>;
  select: (workspaceId: string, notificationId: string | null) => void;
}

export const useInboxSelectionStore = create<InboxSelectionState>((set) => ({
  selectedByWorkspace: {},
  select: (workspaceId, notificationId) => set((state) => ({
    selectedByWorkspace: { ...state.selectedByWorkspace, [workspaceId]: notificationId },
  })),
}));
