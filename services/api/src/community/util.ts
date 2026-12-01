import { z } from 'zod';

export interface Reply {
  status: number;
  body: unknown;
}

export const ok = (body: unknown, status = 200): Reply => ({ status, body });
export const fail = (status: number, error: string, message: string): Reply => ({ status, body: { error, message } });
export const notFound = (what = 'that'): Reply => fail(404, 'not_found', `We could not find ${what}.`);

/** zod failure to a 400 with the first problem in plain words. */
export function invalid(err: z.ZodError): Reply {
  const i = err.issues[0];
  return fail(400, 'invalid_input', `${i?.path.join('.') || 'body'}: ${i?.message ?? 'not understood'}`);
}

export function parse<S extends z.ZodTypeAny>(schema: S, body: unknown): { ok: true; data: z.infer<S> } | { ok: false; reply: Reply } {
  const r = schema.safeParse(body);
  return r.success ? { ok: true, data: r.data } : { ok: false, reply: invalid(r.error) };
}

export const iso = (ms: number): string => new Date(ms).toISOString();

const b64url = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Unguessable token: 24 random bytes (192 bits), URL-safe, 32 characters. */
export function randomToken(bytes = 24): string {
  return b64url(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Short human code (friend code, guild code) from an alphabet without look-alike characters. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomCode(len = 8): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(len));
  let s = '';
  for (const b of bytes) s += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return s;
}

export const newId = (): string => globalThis.crypto.randomUUID();

const hex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const enc = new TextEncoder();

export async function sha256Hex(text: string): Promise<string> {
  return hex(await globalThis.crypto.subtle.digest('SHA-256', enc.encode(text)));
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

/** Constant-time string comparison (length is not secret here: signatures have a fixed length). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const UUID = z.string().uuid();
