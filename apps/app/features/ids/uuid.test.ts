import { describe, expect, it } from 'vitest';
import { EVENT_NAMESPACE, isUuid, sha1, toEventId, uuidV4FromBytes, uuidV5 } from './uuid';

const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const bytesOf = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

describe('sha1', () => {
  it('matches the standard test vectors', () => {
    expect(hexOf(sha1([]))).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(hexOf(sha1(bytesOf('abc')))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(hexOf(sha1(bytesOf('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))).toBe('84983e441c3bd26ebaae4aa1f95129e5e54670f1');
  });
});

describe('uuidV5', () => {
  it('matches the known DNS-namespace vector', () => {
    expect(uuidV5('www.example.com', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
    expect(uuidV5('python.org', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d');
  });
  it('is deterministic, versioned and distinct per name', () => {
    const a = uuidV5('default-timezone', EVENT_NAMESPACE);
    expect(a).toBe(uuidV5('default-timezone', EVENT_NAMESPACE));
    expect(a).not.toBe(uuidV5('onboarding-completed', EVENT_NAMESPACE));
    expect(a[14]).toBe('5');
    expect(isUuid(a)).toBe(true);
  });
  it('handles non-ASCII names', () => {
    expect(isUuid(uuidV5('café \u{1F600}', EVENT_NAMESPACE))).toBe(true);
  });
});

describe('uuidV4FromBytes / isUuid / toEventId', () => {
  it('sets version and variant bits', () => {
    const u = uuidV4FromBytes(new Array(16).fill(255));
    expect(u).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    expect(isUuid(u)).toBe(true);
  });
  it('rejects non-UUIDs', () => {
    expect(isUuid('default-timezone')).toBe(false);
    expect(isUuid('lc:abc-123')).toBe(false);
    expect(isUuid('')).toBe(false);
  });
  it('keeps UUIDs and maps other ids deterministically', () => {
    const u = uuidV4FromBytes(new Array(16).fill(7));
    expect(toEventId(u)).toBe(u);
    expect(toEventId('lc:x')).toBe(toEventId('lc:x'));
    expect(isUuid(toEventId('lc:x'))).toBe(true);
  });
});
