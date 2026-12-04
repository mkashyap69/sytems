// The one place the Firebase SDK is imported, and only ever through `import('./sdk')`, so Metro puts the whole SDK
// in a single lazy chunk. Importing it from two async entry points would hoist it into the shared eager chunk.
import { getApp, getApps, initializeApp } from 'firebase/app';
import * as authSdk from 'firebase/auth';
import { sessionPersistence } from './persistence';

export { getApp, getApps, initializeApp, sessionPersistence };
export const auth = authSdk;
export type AuthSdk = typeof authSdk;
