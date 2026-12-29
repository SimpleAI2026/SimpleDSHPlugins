import { createContext, createElement, useContext, type ReactNode } from 'react';

/** 公共样式按插件限定作用域；挂到 body 的弹层需要带上同一个属性。 */
const ScopeContext = createContext('');

export function UiScope({ scope, children }: { scope: string; children: ReactNode }) {
  return createElement(ScopeContext.Provider, { value: scope }, children);
}

export const useUiScope = () => useContext(ScopeContext);
