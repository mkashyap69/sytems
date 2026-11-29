import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FIRST_LEVEL_ID, getLevel } from '../../features/level/content';
import { BEAT_LABEL, BeatView } from '../../features/level/Beats';
import { xpForLevel, XP_FOR_FINISHING, XP_PER_STAR } from '@stackopolis/game-core';
import { initLevel, levelReducer, progressOf } from '../../features/level/reducer';
import { createId } from '../../features/progress/store';
import { record, progress as progressStore } from '../../features/progress';
import { elapsedSince, formatTimer, getRemaining, tickSession, useSessionRemaining } from '../../features/session/session';
import { Btn, Card, Chip, StarRow, Txt } from '../../features/ui/kit';
import { C } from '../../features/ui/theme';

export default function LevelScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const level = getLevel(id ?? FIRST_LEVEL_ID);
  if (!level) return <Missing id={String(id)} />;
  return <Player level={level} />;
}

function Missing({ id }: { id: string }) {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Txt>{`There is no level called "${id}".`}</Txt>
      <Btn label="Back to town" onPress={() => router.dismissTo('/')} />
    </SafeAreaView>
  );
}

function Player({ level }: { level: NonNullable<ReturnType<typeof getLevel>> }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(levelReducer, level.beats, initLevel);
  const remaining = useSessionRemaining();
  // One id per visit makes every event of this visit idempotent (double effects, double taps).
  const [attempt] = useState(() => createId(progressStore.now()));
  const startRemaining = useRef(getRemaining());
  const finished = useRef(false);
  const finalStars = Math.max(1, state.stars) as 1 | 2 | 3;

  useEffect(() => {
    record({ id: `ss:${attempt}`, type: 'SessionStarted' });
    // Leaving mid-level still counts the minutes spent.
    return () => {
      if (!finished.current) record({ id: `sx:${attempt}`, type: 'SessionFinished', minutes: elapsedSince(startRemaining.current) / 60 });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Finishing the level records the result; xp comes from game-core, not from this screen.
  useEffect(() => {
    if (!state.finished) return;
    record({
      id: `lc:${attempt}`,
      type: 'LevelCompleted',
      levelId: level.id,
      stars: finalStars,
      xp: xpForLevel(finalStars),
      conceptIds: [...level.concepts],
    });
    finished.current = true;
    record({ id: `sf:${attempt}`, type: 'SessionFinished', minutes: elapsedSince(startRemaining.current) / 60 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.finished]);

  // The session timer only counts down while a level is open.
  useEffect(() => {
    const h = setInterval(() => tickSession(1), 1000);
    return () => clearInterval(h);
  }, []);

  const beat = level.beats[state.beatIndex]!;
  const progress = progressOf(state);
  const home = () => router.dismissTo('/');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
        <Pressable testID="exit" accessibilityRole="button" accessibilityLabel="Leave the level" onPress={home} hitSlop={10}>
          <Txt style={{ fontSize: 22, fontWeight: '800', color: C.sub }}>X</Txt>
        </Pressable>
        <View
          style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: C.sand, overflow: 'hidden' }}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          testID="progress"
        >
          <View style={{ width: `${Math.round(progress * 100)}%`, height: 12, backgroundColor: C.good, borderRadius: 6 }} />
        </View>
        <Chip testID="timer" label="Session" value={formatTimer(remaining)} />
      </View>
      {!state.finished && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
          <Txt testID="beat-label" style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>
            {`${state.beatIndex + 1} of ${level.beats.length}: ${beat.title ?? BEAT_LABEL[beat.beat] ?? beat.beat}`}
          </Txt>
        </View>
      )}

      {state.finished ? (
        <Finish title={level.title} stars={finalStars} onHome={home} />
      ) : (
        <View style={{ flex: 1 }}>
          <BeatView
            key={state.beatIndex}
            beat={beat}
            step={state.step}
            onAdvance={() => dispatch({ type: 'advance' })}
            onBuildResult={(passed, stars) => dispatch({ type: 'buildResult', passed, stars })}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

function Finish({ title, stars, onHome }: { title: string; stars: 0 | 1 | 2 | 3; onHome: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }} testID="finish">
      <Txt style={{ fontSize: 30, fontWeight: '800' }}>Level complete</Txt>
      <Txt style={{ color: C.sub }}>{title}</Txt>
      <StarRow stars={stars} size={56} testID="finish-stars" />
      <Card style={{ alignItems: 'center', minWidth: 260 }}>
        <Txt testID="xp" style={{ fontSize: 28, fontWeight: '800', color: C.primary }}>{`+${xpForLevel(stars)} XP`}</Txt>
        <Txt style={{ color: C.sub, fontSize: 14 }}>{`${XP_PER_STAR} per star (${stars}) + ${XP_FOR_FINISHING} for finishing`}</Txt>
      </Card>
      <Btn testID="back-to-town" label="Back to town" tone="good" onPress={onHome} />
    </View>
  );
}
