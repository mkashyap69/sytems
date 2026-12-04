import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { usePlayer } from '../progress';
import { Btn, Mono, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { achievementCounts, achievementGrid } from './achievementsView';
import { ScreenFrame } from './ScreenFrame';
import { LazyShareCard as ShareCard } from './LazyShareCard';
import { t } from '../i18n';

const STREAK_ID = /^streak-(\d+)$/;

export function AchievementsScreen() {
  const { state } = usePlayer();
  const grid = useMemo(() => achievementGrid(state), [state]);
  const counts = achievementCounts(grid);
  const [sharing, setSharing] = useState<number | null>(null);
  return (
    <ScreenFrame title={t('community.achievementsScreen.achievements')} testID="achievements">
      <Mono testID="achievements-count" style={{ color: C.sub, fontSize: 13 }}>{t('community.achievementsScreen.ofUnlocked', { unlocked: counts.unlocked, total: counts.total })}</Mono>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {grid.map((a) => {
          const streakDays = a.unlocked ? Number(STREAK_ID.exec(a.id)?.[1] ?? 0) : 0;
          const ink = a.unlocked ? C.primaryFg : C.sub;
          const sub = a.unlocked ? '#4A4F5C' : C.muted;
          return (
            <View
              key={a.id}
              testID={`achievement-${a.id}`}
              style={{ flexBasis: '47%', flexGrow: 1, minWidth: 150, padding: 14, gap: 6, borderRadius: 14, borderWidth: 1, borderColor: a.unlocked ? C.primaryBg : C.line, backgroundColor: a.unlocked ? C.primaryBg : C.card }}
            >
              <View accessible accessibilityLabel={`${a.title}. ${a.unlocked ? `Unlocked ${a.date}` : `Locked. ${a.hint}`}`} style={{ gap: 4 }}>
                <Txt style={{ fontSize: 11, letterSpacing: 0.8, fontWeight: '500', color: sub }}>{(a.unlocked ? t('community.achievementsScreen.unlocked') : t('community.achievementsScreen.locked')).toUpperCase()}</Txt>
                <Txt style={{ fontWeight: '600', fontSize: 16, color: ink }}>{a.title}</Txt>
                <Txt style={{ fontSize: 13, lineHeight: 19, color: sub }}>{a.hint}</Txt>
                <Mono testID={`achievement-${a.id}-status`} style={{ fontSize: 12, color: sub }}>
                  {a.unlocked ? t('community.achievementsScreen.unlockedBytes', { date: a.date, bytes: a.bytes }) : t('community.achievementsScreen.rewardBytes', { bytes: a.bytes })}
                </Mono>
              </View>
              {streakDays > 0 && <Btn small tone="secondary" testID={`share-${a.id}`} label={sharing === streakDays ? t('community.achievementsScreen.hideCard') : t('community.achievementsScreen.share')} onPress={() => setSharing((s) => (s === streakDays ? null : streakDays))} style={{ backgroundColor: C.bg, borderColor: C.bg }} textStyle={{ color: C.ink }} />}
              {streakDays > 0 && sharing === streakDays && <ShareCard input={{ kind: 'streak-milestone', days: streakDays }} testID="streak-share-card" />}
            </View>
          );
        })}
      </View>
    </ScreenFrame>
  );
}
