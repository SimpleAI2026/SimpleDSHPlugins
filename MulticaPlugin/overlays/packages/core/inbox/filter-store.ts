import { create } from 'zustand';

export interface InboxFilterState {
  type: string;
  status: string;
  priority: string;
  set: (key: 'type' | 'status' | 'priority', value: string) => void;
  clear: () => void;
}

export const useInboxFilterStore = create<InboxFilterState>((set) => ({
  type: '',
  status: '',
  priority: '',
  set: (key, value) => set({ [key]: value }),
  clear: () => set({ type: '', status: '', priority: '' }),
}));
