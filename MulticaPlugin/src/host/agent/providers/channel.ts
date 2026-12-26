export class BoundedAsyncChannel<T> implements AsyncIterable<T> {
  private readonly maxSize: number;
  private queue: T[] = [];
  private consumers: Array<{
    resolve: (result: IteratorResult<T>) => void;
    reject: (cause: unknown) => void;
  }> = [];
  private producers: Array<{ value: T; resolve: () => void }> = [];
  private closed = false;
  private failure: unknown = null;

  constructor(maxSize = 256) {
    if (!Number.isInteger(maxSize) || maxSize < 1) throw new Error('Channel capacity must be positive');
    this.maxSize = maxSize;
  }

  async push(value: T): Promise<void> {
    if (this.closed) throw new Error('Cannot push to a closed channel');
    const consumer = this.consumers.shift();
    if (consumer) {
      consumer.resolve({ value, done: false });
      return;
    }
    if (this.queue.length < this.maxSize) {
      this.queue.push(value);
      return;
    }
    await new Promise<void>((resolve) => this.producers.push({ value, resolve }));
  }

  private next(): Promise<IteratorResult<T>> {
    const value = this.queue.shift();
    if (value !== undefined) {
      const producer = this.producers.shift();
      if (producer) {
        this.queue.push(producer.value);
        producer.resolve();
      }
      return Promise.resolve({ value, done: false });
    }
    if (this.failure) return Promise.reject(this.failure);
    if (this.closed) return Promise.resolve({ value: undefined, done: true });
    return new Promise((resolve, reject) => this.consumers.push({ resolve, reject }));
  }

  close(): void {
    this.closed = true;
    for (const producer of this.producers.splice(0)) producer.resolve();
    for (const consumer of this.consumers.splice(0)) consumer.resolve({ value: undefined, done: true });
  }

  fail(cause: unknown): void {
    this.failure = cause;
    this.closed = true;
    for (const producer of this.producers.splice(0)) producer.resolve();
    for (const consumer of this.consumers.splice(0)) consumer.reject(cause);
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return { next: () => this.next() };
  }
}
