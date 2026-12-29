export type DiagramRender = (
  source: string,
  config: Record<string, unknown>,
  signal?: AbortSignal,
) => Promise<string>;

export type DiagramSanitize = (svg: string) => string;

export interface DiagramQueue {
  run<T>(task: () => T | Promise<T>, signal?: AbortSignal): Promise<T>;
}

export function createDiagramAbortError(): Error {
  const error = new Error('图表渲染已取消');
  error.name = 'AbortError';
  return error;
}

export function isDiagramAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

/** 同一队列中的任务串行执行；单个任务失败不影响后续任务。 */
export function createDiagramQueue(): DiagramQueue {
  let tail: Promise<void> = Promise.resolve();
  return {
    run<T>(task: () => T | Promise<T>, signal?: AbortSignal): Promise<T> {
      const result = tail.then(async () => {
        if (signal?.aborted) throw createDiagramAbortError();
        let value: T;
        try {
          value = await task();
        } catch (error) {
          if (signal?.aborted) throw createDiagramAbortError();
          throw error;
        }
        if (signal?.aborted) throw createDiagramAbortError();
        return value;
      });
      tail = result.then(() => undefined, () => undefined);
      return result;
    },
  };
}

/** 默认队列；同一插件内的公共图表组件共用。 */
export const sharedDiagramQueue: DiagramQueue = createDiagramQueue();
