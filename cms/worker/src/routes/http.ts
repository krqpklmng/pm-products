export interface Result { status: number; body: unknown }
export const ok = (body: unknown = { ok: true }): Result => ({ status: 200, body });
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}): Result => ({ status, body: { error, ...extra } });
export const MANAGERS = ["owner", "superadmin"];
export const ROLES = ["cashier", "stacker", "coach", "admin", "owner", "superadmin"];
export const USERNAME = /^[a-z0-9._-]{1,40}$/;
