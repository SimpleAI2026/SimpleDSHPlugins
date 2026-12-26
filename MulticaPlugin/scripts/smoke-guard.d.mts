export const REAL_SMOKE_ENV: string;
export function pluginRoot(): string;
export function checkRealSmokeAuthorization(env?: NodeJS.ProcessEnv, argv?: string[]): { ok: boolean; reason: string | null };
export function createSmokeRepository(prefix: string): { fixture: string; repository: string };
export function argValue(argv: string[], flag: string): string | undefined;
