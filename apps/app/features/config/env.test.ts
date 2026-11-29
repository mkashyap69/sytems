import { describe, expect, it } from 'vitest';
import { parseConfig, syncSetup } from './env';

describe('config', () => {
  it('with nothing set, sync is off and nothing is enabled', () => {
    const c = parseConfig({});
    expect(syncSetup(c)).toBeNull();
    expect(c).toMatchObject({ posthogKey: null, sentryDsn: null, authFake: false });
  });
  it('treats blank values as unset', () => {
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_SUPABASE_URL: ' ', EXPO_PUBLIC_SUPABASE_ANON_KEY: '' }))).toBeNull();
  });
  it('needs both the Supabase URL and key; defaults the sync URL to the functions path', () => {
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_SUPABASE_URL: 'https://x.supabase.co' }))).toBeNull();
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_SUPABASE_URL: 'https://x.supabase.co/', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k' }))).toEqual({
      baseUrl: 'https://x.supabase.co/functions/v1',
      auth: 'supabase',
    });
  });
  it('an explicit sync URL wins; the fake auth needs a sync URL', () => {
    expect(
      syncSetup(parseConfig({ EXPO_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'k', EXPO_PUBLIC_SYNC_URL: 'http://localhost:1/' })),
    ).toEqual({ baseUrl: 'http://localhost:1', auth: 'supabase' });
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_AUTH_FAKE: '1' }))).toBeNull();
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_SYNC_URL: 'http://localhost:1' }))).toEqual({ baseUrl: 'http://localhost:1', auth: 'fake' });
  });
});
