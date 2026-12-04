// Native: Firebase Auth keeps the session in AsyncStorage. The React Native build of the SDK exports
// getReactNativePersistence, but the default (web) typings do not, so it is looked up loosely.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Persistence } from 'firebase/auth';
import * as A from 'firebase/auth';

type Rn = { getReactNativePersistence?: (storage: unknown) => Persistence };

export function sessionPersistence(): Persistence[] {
  const make = (A as unknown as Rn).getReactNativePersistence;
  if (!make) throw new Error('This build of Firebase Auth has no React Native persistence.');
  return [make(AsyncStorage)];
}
