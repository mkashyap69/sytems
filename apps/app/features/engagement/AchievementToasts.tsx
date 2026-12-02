// Global achievement toasts, mounted once in the root layout. Watches the player's state; when a recorded event unlocks
// something new it shows a short toast. Switching to another player's log or loading the log does not toast.
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { PlayerState } from '@stackopolis/game-core/core';
import { usePlayer } from '../progress';
import { Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { toastsFor, type Toast } from './achievementsView';
import { t } from '../i18n';

const SHOW_MS = 4500;

export function AchievementToasts() {
  const { state, ready, now } = usePlayer();
  const router = useRouter();
  const prev = useRef<PlayerState | null>(null);
  const [queue, setQueue] = useState<Toast[]>([]);

  useEffect(() => {
    if (!ready) {
      prev.current = null; // the log is loading or being swapped: start fresh afterwards
      return;
    }
    const before = prev.current;
    prev.current = state;
    if (!before || before === state) return;
    const fresh = toastsFor(before, state, now);
    if (fresh.length > 0) setQueue((q) => [...q, ...fresh.filter((t) => !q.some((x) => x.id === t.id))]);
  }, [state, ready, now]);

  const head = queue[0];
  useEffect(() => {
    if (!head) return;
    const h = setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => clearTimeout(h);
  }, [head]);

  if (!head) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center', zIndex: 1000 }}>
      <Pressable
        testID="achievement-toast"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={t('services.achievementToasts.achievementUnlockedPlusBytes', { title: head.title, bytes: head.bytes })}
        onPress={() => {
          setQueue((q) => q.slice(1));
          router.push('/achievements');
        }}
        style={{ backgroundColor: C.ink, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 18, maxWidth: 420, borderBottomWidth: 4, borderBottomColor: C.amber, gap: 2 }}
      >
        <Txt style={{ color: C.amber, fontSize: 12, fontWeight: '800' }}>{t('services.achievementToasts.achievementUnlocked')}</Txt>
        <Txt testID="achievement-toast-title" style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>{head.title}</Txt>
        <Txt style={{ color: '#E3DCCD', fontSize: 13 }}>{t('services.achievementToasts.bytesTapToSeeAll', { bytes: head.bytes })}</Txt>
      </Pressable>
    </View>
  );
}
