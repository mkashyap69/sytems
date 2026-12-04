import { describe, expect, it } from 'vitest';
import { parseConfig, syncSetup } from './env';

const FB = {
  EXPO_PUBLIC_FIREBASE_API_KEY: 'key',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'p.firebaseapp.com',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'p',
  EXPO_PUBLIC_FIREBASE_APP_ID: '1:2:web:3',
};

describe('config', () => {
  it('with nothing set, sync is off and nothing is enabled', () => {
    const c = parseConfig({});
    expect(syncSetup(c)).toBeNull();
    expect(c).toMatchObject({ posthogKey: null, sentryDsn: null, authFake: false, firebase: null, apiUrl: null });
  });
  it('treats blank values as unset', () => {
    expect(syncSetup(parseConfig({ ...FB, EXPO_PUBLIC_FIREBASE_API_KEY: ' ', EXPO_PUBLIC_API_URL: 'https://api.example' }))).toBeNull();
    expect(parseConfig({ EXPO_PUBLIC_API_URL: ' ' }).apiUrl).toBeNull();
  });
  it('needs all four Firebase values and the API URL; the API URL is used as-is minus trailing slashes', () => {
    expect(syncSetup(parseConfig(FB))).toBeNull();
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_API_URL: 'https://api.example' }))).toBeNull();
    expect(syncSetup(parseConfig({ ...FB, EXPO_PUBLIC_FIREBASE_APP_ID: undefined, EXPO_PUBLIC_API_URL: 'https://api.example' }))).toBeNull();
    expect(syncSetup(parseConfig({ ...FB, EXPO_PUBLIC_API_URL: 'https://api.example/' }))).toEqual({ baseUrl: 'https://api.example', auth: 'firebase' });
    expect(parseConfig(FB).firebase).toEqual({ apiKey: 'key', authDomain: 'p.firebaseapp.com', projectId: 'p', appId: '1:2:web:3' });
  });
  it('the fake auth needs an API URL and wins over Firebase', () => {
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_AUTH_FAKE: '1' }))).toBeNull();
    expect(syncSetup(parseConfig({ EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_API_URL: 'http://localhost:1' }))).toEqual({ baseUrl: 'http://localhost:1', auth: 'fake' });
    expect(syncSetup(parseConfig({ ...FB, EXPO_PUBLIC_AUTH_FAKE: '1', EXPO_PUBLIC_API_URL: 'http://localhost:1' }))?.auth).toBe('fake');
  });
});
