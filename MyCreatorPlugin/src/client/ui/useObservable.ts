import { useSyncExternalStore } from 'react';
import type { Observable } from '../domain/observable.ts';

export function useObservable<T>(source: Observable<T>): T {
  return useSyncExternalStore(source.subscribe, source.get, source.get);
}
