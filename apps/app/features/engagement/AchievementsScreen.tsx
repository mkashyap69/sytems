import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { buildSharePayload } from '@stackopolis/game-core';
import { usePlayer } from '../progress';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { achievementCounts, achievementGrid } from './achievementsView';
import { ScreenFrame } from './ScreenFrame';
import { LazyShareCard as ShareCard } from './LazyShareCard';

const STREAK_ID = /^streak-(\d+)$/;

export function AchievementsScreen() {
  const { state } = usePlayer();
  const grid = useMemo(() => achievementGrid(state), [state]);
  const counts = achievementCounts(grid);
  const [sharing, setSharing] = useState<number | null>(null);
  return (
    <ScreenFrame title="Achievements" testID="achievements">
      <Txt testID="achievements-count" style={{ color: C.sub }}>{`${counts.unlocked} of ${counts.total} unlocked`}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {grid.map((a) => {
          const streakDays = a.unlocked ? Number(STREAK_ID.exec(a.id)?.[1] ?? 0) : 0;
          return (
            <Card
              key={a.id}
              testID={`achievement-${a.id}`}
              style={{ flexBasis: '47%', flexGrow: 1, minWidth: 220, opacity: a.unlocked ? 1 : 0.8, backgroundColor: a.unlocked ? '#FFFDF2' : '#F1ECE0', borderBottomColor: a.unlocked ? C.amber : C.line }}
            >
              <View accessible accessibilityLabel={`${a.title}. ${a.unlocked ? `Unlocked ${a.date}` : `Locked. ${a.hint}`}`} style={{ gap: 4 }}>
                <Txt style={{ fontSize: 12, fontWeight: '800', color: a.unlocked ? C.goodDark : C.sub }}>{a.unlocked ? 'UNLOCKED' : 'LOCKED'}</Txt>
                <Txt style={{ fontWeight: '800', fontSize: 17 }}>{a.title}</Txt>
                <Txt style={{ fontSize: 14, color: C.sub }}>{a.hint}</Txt>
                <Txt testID={`achievement-${a.id}-status`} style={{ fontSize: 13, color: a.unlocked ? C.goodDark : C.sub }}>
                  {a.unlocked ? `Unlocked ${a.date}. +${a.bytes} Bytes` : `Reward: ${a.bytes} Bytes`}
                </Txt>
              </View>
              {streakDays > 0 && <Btn small tone="sand" testID={`share-${a.id}`} label={sharing === streakDays ? 'Hide card' : 'Share'} onPress={() => setSharing((s) => (s === streakDays ? null : streakDays))} />}
              {streakDays > 0 && sharing === streakDays && <ShareCard payload={buildSharePayload({ kind: 'streak-milestone', days: streakDays })} testID="streak-share-card" />}
            </Card>
          );
        })}
      </View>
    </ScreenFrame>
  );
}
