import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

function hash(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

export class RunTokenStore {
  private readonly tokens = new Map<string, Buffer>();

  issue(runId: string): string {
    const token = randomBytes(32).toString('base64url');
    this.tokens.set(runId, hash(token));
    return token;
  }

  verify(runId: string, token: string): boolean {
    const expected = this.tokens.get(runId);
    if (!expected) return false;
    const actual = hash(token);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  revoke(runId: string): void {
    this.tokens.delete(runId);
  }

  clear(): void {
    this.tokens.clear();
  }
}
