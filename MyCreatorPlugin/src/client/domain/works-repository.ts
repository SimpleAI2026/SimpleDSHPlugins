import { normalizeWorks } from './works.ts';
import { observable } from './observable.ts';

/**
 * The single writer of the works list. It outlives the media page, so results that
 * arrive after the author switched away are still recorded and saved.
 */
export function createWorksRepository(storage: any) {
  const items = observable<any[] | null>(null);
  const saveFailed = observable(false);
  let timer: number | null = null;
  let observers = 0;

  const get = (): any[] => {
    const current = items.get();
    if (current) return current;
    const loaded = normalizeWorks(storage.loadItems());
    items.set(loaded);
    return loaded;
  };

  const flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    const current = items.get();
    if (!current) return;
    saveFailed.set(storage.saveItems(current) === false);
  };

  const schedule = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      flush();
    }, 300);
  };

  return {
    get,
    flush,
    saveFailed,
    /** Re-reads storage for a fresh page view; in-memory state wins while work is in flight. */
    reload(busy: boolean) {
      if (observers === 0 && !busy) {
        // Only write what is still unsaved: storage may hold newer data from another tab.
        if (timer !== null) flush();
        items.set(null);
      }
      get();
    },
    subscribe(listener: () => void) {
      observers += 1;
      const off = items.subscribe(listener);
      return () => {
        observers -= 1;
        off();
      };
    },
    commit(updater: (current: any[]) => any[], durable = false) {
      const next = updater(get());
      if (durable && storage.saveItems(next) === false) throw new Error('storageUnavailable');
      items.set(next);
      schedule();
    },
  };
}

export type WorksRepository = ReturnType<typeof createWorksRepository>;
