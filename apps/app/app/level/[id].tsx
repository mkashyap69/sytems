import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Path, Svg } from '../../features/ui/svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FIRST_LEVEL_ID, getLevel, getLevelTitle, useContent } from '../../features/level/content';
import { BEAT_LABEL, BeatView } from '../../features/level/Beats';
import { streakInfo, xpForLevel, XP_FOR_FINISHING, XP_PER_STAR } from '@stackopolis/game-core/core';
import { LazyShareCard as ShareCard } from '../../features/engagement/LazyShareCard';
import { isBossLevel, isCapstoneLevel } from '../../features/level/capstone';
import { markerOf } from '../../features/dojo/markers';
import { LazyBossFrame } from '../../features/practice/lazy';
import { getWorld } from '../../features/level/content';
import { initLevel, levelReducer, levelStars, progressOf } from '../../features/level/reducer';
import { devOverride, levelAccess } from '../../features/progress/guard';
import { conceptForScored } from '../../features/level/scoring';
import { randomUuid } from '../../platform/uuid';
import { syncSoon } from '../../features/services/loader';
import { telemetry } from '../../features/telemetry';
import { curriculum, neverTestedOut, record, progress as progressStore, usePlayer } from '../../features/progress';
import { elapsedSince, formatTimer, getRemaining, tickSession, useSessionRemaining } from '../../features/session/session';
import { BlockFace, Btn, Card, Chip, Mono, StarRow, Txt } from '../../features/ui/kit';
import { C } from '../../features/ui/theme';
import { t } from '../../features/i18n';
import '../../generated/i18n/ns/level';

export default function LevelScreen() {
  const { id, dev } = useLocalSearchParams<{ id: string; dev?: string }>();
  const { state, ready } = usePlayer();
  const full = useContent();
  // The level text loads on demand (its own chunk on web); show the same quiet screen as while progress loads.
  if (!full) return <SafeAreaView style={{ flex: 1 }} testID="level-loading" />;
  const level = getLevel(id ?? FIRST_LEVEL_ID);
  if (!level) return <Missing id={String(id)} />;
  // Wait for saved progress before judging: a fresh state would make every level look locked.
  if (!ready) return <SafeAreaView style={{ flex: 1 }} testID="level-loading" />;
  const access = levelAccess(curriculum, state, level.id, devOverride(typeof __DEV__ !== 'undefined' && __DEV__, dev), neverTestedOut);
  if (!access.allowed) return <NotYet previousId={access.previousId} nextId={access.nextUnlockedId} />;
  return <Player level={level} />;
}

function NotYet({ previousId, nextId }: { previousId: string | null; nextId: string | null }) {
  const router = useRouter();
  const prevTitle = previousId ? (getLevelTitle(previousId) ?? previousId) : null;
  const nextTitle = nextId ? (getLevelTitle(nextId) ?? nextId) : null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }} testID="level-locked">
      <BlockFace name="Wren" size={72} />
      <Txt style={{ fontSize: 24, fontWeight: '600' }}>{t('level.id.notYet')}</Txt>
      <Txt style={{ fontSize: 18, textAlign: 'center', lineHeight: 26 }}>
        {prevTitle ? t('level.id.finishFirstThenThisOne', { prevTitle }) : t('level.id.thisLevelOpensOnceThe')}
      </Txt>
      {nextId && <Btn testID="locked-go-next" label={t('level.id.goTo', { nextTitle })} onPress={() => router.replace(`/level/${nextId}`)} />}
      <Btn testID="locked-home" tone="sand" label={t('level.id.backToTown')} onPress={() => router.dismissTo('/')} />
    </SafeAreaView>
  );
}

function Missing({ id }: { id: string }) {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Txt>{t('level.id.thereIsNoLevelCalled', { id })}</Txt>
      <Btn label={t('level.id.backToTown')} onPress={() => router.dismissTo('/')} />
    </SafeAreaView>
  );
}

function Player({ level }: { level: NonNullable<ReturnType<typeof getLevel>> }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(levelReducer, level.beats, initLevel);
  const remaining = useSessionRemaining();
  // One id per visit makes every event of this visit idempotent (double effects, double taps).
  const [attempt] = useState(() => randomUuid());
  const startRemaining = useRef(getRemaining());
  const finished = useRef(false);
  const finalStars = levelStars(state);
  const chapterTitle = getWorld(level.world)?.chapters.find((c) => c.id === level.chapter)?.title;
  const flags = { capstone: level.capstone, boss: level.boss };
  const capstone = isCapstoneLevel(level.id, level.chapter, chapterTitle, flags);
  const boss = isBossLevel(flags);
  const answerCount = useRef(0);

  useEffect(() => {
    record({ id: `ss:${attempt}`, type: 'SessionStarted' });
    telemetry.track('level_started', { level_id: level.id });
    telemetry.track('session_started');
    // Leaving mid-level still counts the minutes spent.
    return () => {
      if (!finished.current) {
        const minutes = elapsedSince(startRemaining.current) / 60;
        record({ id: `sx:${attempt}`, type: 'SessionFinished', minutes });
        telemetry.track('session_finished', { minutes, finished_level: false });
        void syncSoon('level');
      }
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
      ...(state.hard ? { hard: true } : {}),
      ...(capstone ? { capstone: true } : {}),
    });
    // A boss level is an interview: its stars become a scorecard that feeds Interview Readiness.
    if (boss) record({ id: `is:${attempt}`, type: 'InterviewScored', conceptIds: [...level.concepts, markerOf('boss', level.id)], score: finalStars / 3 });
    finished.current = true;
    const minutes = elapsedSince(startRemaining.current) / 60;
    record({ id: `sf:${attempt}`, type: 'SessionFinished', minutes });
    telemetry.track('level_completed', { level_id: level.id, stars: finalStars });
    telemetry.track('session_finished', { minutes, finished_level: true });
    void syncSoon('level');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.finished]);

  // Moving on to the next beat means the previous one is done.
  const lastBeat = useRef(state.beatIndex);
  useEffect(() => {
    if (state.beatIndex > lastBeat.current) telemetry.track('beat_completed', { level_id: level.id, beat_index: lastBeat.current, beat: level.beats[lastBeat.current]?.beat ?? 'unknown' });
    lastBeat.current = state.beatIndex;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.beatIndex]);

  // The session timer only counts down while a level is open.
  useEffect(() => {
    const h = setInterval(() => tickSession(1), 1000);
    return () => clearInterval(h);
  }, []);

  const beat = level.beats[state.beatIndex]!;
  const progress = progressOf(state);
  const home = () => router.dismissTo('/');

  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.line }}>
        <Pressable
          testID="exit"
          accessibilityRole="button"
          accessibilityLabel={t('level.id.leaveTheLevel')}
          onPress={home}
          hitSlop={8}
          style={{ width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}
        >
          <Svg width={14} height={14} viewBox="0 0 14 14">
            <Path d="M9 2.5 L4.5 7 L9 11.5" stroke={C.ink} strokeWidth={1.6} fill="none" />
          </Svg>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt numberOfLines={1} style={{ fontSize: 15, fontWeight: '600' }}>{level.title}</Txt>
          {!state.finished && (
            <Txt testID="beat-label" numberOfLines={1} style={{ fontSize: 12, color: C.muted }}>
              {`${state.beatIndex + 1} of ${level.beats.length}: ${beat.title ?? BEAT_LABEL[beat.beat] ?? beat.beat}`}
            </Txt>
          )}
        </View>
        <Chip testID="timer" label={t('level.id.session')} value={formatTimer(remaining)} />
      </View>
      <View
        style={{ flexDirection: 'row', gap: 3, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
        testID="progress"
      >
        {level.beats.map((_, i) => (
          <View key={i} style={{ flex: 1, maxWidth: 28, height: 3, borderRadius: 2, backgroundColor: i < state.beatIndex || state.finished ? C.ink : i === state.beatIndex ? C.sub : C.borderStrong }} />
        ))}
      </View>

      {state.finished ? (
        <Finish title={level.title} stars={finalStars} onHome={home} />
      ) : (
        <View style={{ flex: 1 }}>
          <BeatView
            key={state.beatIndex}
            beat={beat}
            step={state.step}
            levelId={level.id}
            onAdvance={() => dispatch({ type: 'advance' })}
            onBuildResult={(passed, stars, hard) => dispatch({ type: 'buildResult', passed, stars, hard })}
            onAnswer={(correct, conceptId) => {
              dispatch({ type: 'answered', correct });
              const scoredIndex = Math.max(0, state.scoredBeats.indexOf(state.beatIndex));
              record({
                id: `ba:${attempt}:${answerCount.current++}`,
                type: 'BeatAnswered',
                conceptId: conceptId ?? conceptForScored(level.concepts, scoredIndex),
                correct,
              });
            }}
          />
        </View>
      )}
    </>
  );
  return boss ? (
    // The body mounts only once the board has loaded (a blank shows meanwhile), so a beat never remounts and loses its place.
    <LazyBossFrame title={level.title}>{body}</LazyBossFrame>
  ) : (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>{body}</SafeAreaView>
  );
}

function Finish({ title, stars, onHome }: { title: string; stars: 0 | 1 | 2 | 3; onHome: () => void }) {
  const { state, now } = usePlayer();
  const [sharing, setSharing] = useState(false);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }} testID="finish">
      <Txt style={{ fontSize: 28, fontWeight: '600', letterSpacing: -0.4 }}>{t('level.id.levelComplete')}</Txt>
      <Txt style={{ color: C.sub }}>{title}</Txt>
      <StarRow stars={stars} size={48} testID="finish-stars" />
      <Card style={{ alignItems: 'center', minWidth: 260 }}>
        <Mono testID="xp" style={{ fontSize: 28, color: C.ink }}>{`+${xpForLevel(stars)} XP`}</Mono>
        <Txt style={{ color: C.sub, fontSize: 14 }}>{t('level.id.perStarForFinishing', { XP_PER_STAR, stars, XP_FOR_FINISHING })}</Txt>
      </Card>
      {sharing && stars > 0 && (
        <View style={{ width: '100%', maxWidth: 420 }}>
          <ShareCard input={{ kind: 'level-complete', levelTitle: title, stars: stars as 1 | 2 | 3, xp: xpForLevel(stars), streak: streakInfo(state, now).current }} />
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        {stars > 0 && <Btn testID="share-level" small tone="sand" label={sharing ? t('level.id.hideCard') : t('level.id.shareThisBuild')} onPress={() => setSharing((v) => !v)} />}
        <Btn testID="back-to-town" label={t('level.id.backToTown')} onPress={onHome} />
      </View>
    </View>
  );
}
