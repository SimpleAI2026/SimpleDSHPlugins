import { createContext, useContext, type ReactNode } from 'react';

const AppShellContext = createContext({ id: 'multica', v1Enabled: false });

export function AppShellProvider({ children }: { children: ReactNode }) {
  return <AppShellContext.Provider value={{ id: 'multica', v1Enabled: false }}>{children}</AppShellContext.Provider>;
}

export function useAppShell() {
  return useContext(AppShellContext);
}
