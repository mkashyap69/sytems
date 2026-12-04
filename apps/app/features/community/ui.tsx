// Small pieces every community screen shares: loading a call into a screen state, the plain-words failure card
// (sign in, offline, Pro upsell, refused), a text field, and copy/share helpers.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { Platform, Share, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { ScreenFrame } from '../engagement/ScreenFrame';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import type { Attempt, FailureView } from './failure';
import { t } from '../i18n';

export { ScreenFrame as CommunityFrame };

export type Loaded<T> = { status: 'loading' } | { status: 'ok'; data: T } | { status: 'failed'; failure: FailureView };

/** Runs `fn` on mount and whenever `deps` change; `reload()` runs it again (without flashing the loading state). */
export function useLoad<T>(fn: () => Promise<Attempt<T>>, deps: DependencyList): { state: Loaded<T>; reload: () => void } {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let live = true;
    void fnRef.current().then((r) => {
      if (live) setState(r.ok ? { status: 'ok', data: r.data } : { status: 'failed', failure: r.failure });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // Coming back to a screen that stayed mounted underneath (Back from Sandbox to Gallery) shows fresh data.
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) reload();
      seen.current = true;
    }, [reload]),
  );
  return { state, reload };
}

/** What went wrong, in words, with the one button that helps (sign in, see Plans, try again). */
export function FailureCard({ failure, onRetry, testID = 'failure' }: { failure: FailureView; onRetry?: () => void; testID?: string }) {
  const router = useRouter();
  return (
    <Card testID={testID} style={{ backgroundColor: failure.kind === 'upsell' ? C.selBg : C.warnBg }}>
      <Txt testID={`${testID}-message`} accessibilityLiveRegion="polite" style={{ fontWeight: '700' }}>{failure.message}</Txt>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {failure.kind === 'sign-in' && <Btn testID={`${testID}-sign-in`} small tone="sand" label={t('community.ui.goToProfileToSign')} onPress={() => router.push('/profile')} />}
        {failure.kind === 'upsell' && <Btn testID={`${testID}-plans`} small label={t('community.ui.seePlans')} onPress={() => router.push('/plans')} />}
        {(failure.kind === 'offline' || failure.kind === 'error') && onRetry && <Btn testID={`${testID}-retry`} small tone="sand" label={t('community.ui.tryAgain')} onPress={onRetry} />}
      </View>
    </Card>
  );
}

/** Shows loading, the failure card, or the loaded content. */
export function Loader<T>({ state, onRetry, children, testID = 'loading' }: { state: Loaded<T>; onRetry?: () => void; children: (data: T) => React.ReactNode; testID?: string }) {
  if (state.status === 'loading') return <Txt testID={testID} style={{ color: C.sub }}>{t('community.ui.loading')}</Txt>;
  if (state.status === 'failed') return <FailureCard failure={state.failure} {...(onRetry ? { onRetry } : {})} />;
  return <>{children(state.data)}</>;
}

export function Field({ label, testID, ...rest }: TextInputProps & { testID: string; label: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Txt style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{label}</Txt>
      <TextInput
        {...rest}
        testID={testID}
        accessibilityLabel={label}
        placeholderTextColor={C.sub}
        style={[styles.input, rest.multiline ? { minHeight: 90, textAlignVertical: 'top' } : null]}
      />
    </View>
  );
}

export function Message({ text, testID, tone = 'info' }: { text: string; testID: string; tone?: 'info' | 'good' | 'bad' }) {
  if (!text) return null;
  return (
    <Txt testID={testID} accessibilityLiveRegion="polite" style={{ fontSize: 14, fontWeight: '700', color: tone === 'good' ? C.goodDark : tone === 'bad' ? C.badDark : C.ink }}>
      {text}
    </Txt>
  );
}

/** The web address links should point at. On a phone there is no address bar, so it is configurable. */
export function appOrigin(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return process.env.EXPO_PUBLIC_SHARE_ORIGIN?.trim() || 'https://stackopolis.app';
}

/** Copies on the web (clipboard); opens the share sheet on a phone. */
export async function copyOrShare(text: string, title: string): Promise<'copied' | 'shared' | 'unavailable'> {
  try {
    if (Platform.OS === 'web') {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
    await Share.share({ title, message: text });
    return 'shared';
  } catch {
    return 'unavailable';
  }
}

export function Row({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderColor: C.borderStrong, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.ink, backgroundColor: C.raised, minHeight: 44 },
});
