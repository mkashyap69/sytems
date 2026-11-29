import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useReducer } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FIRST_LEVEL_ID, getLevel } from '../../features/level/content';
import { BEAT_LABEL, BeatView } from '../../features/level/Beats';
import { initLevel, levelReducer, progressOf, xpFor, XP_FOR_FINISHING, XP_PER_STAR } from '../../features/level/reducer';
import { formatTimer, tickSession, useSessionRemaining } from '../../features/session/session';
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
        <Finish title={level.title} stars={state.stars} onHome={home} />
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
        <Txt testID="xp" style={{ fontSize: 28, fontWeight: '800', color: C.primary }}>{`+${xpFor(stars)} XP`}</Txt>
        <Txt style={{ color: C.sub, fontSize: 14 }}>{`${XP_PER_STAR} per star (${stars}) + ${XP_FOR_FINISHING} for finishing`}</Txt>
      </Card>
      <Btn testID="back-to-town" label="Back to town" tone="good" onPress={onHome} />
    </View>
  );
}
