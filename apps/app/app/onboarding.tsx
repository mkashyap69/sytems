// First launch (docs/01 section 8): the 60-second hook, why, daily goal, placement-lite, reminder time.
// Every step has a Skip button. Nothing here needs an account.
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DailyGoalMinutes } from '@stackopolis/game-core';
import { LazyCityScene as CityScene } from '../features/city/LazyCityScene';
import { layoutGraph, WIDE_CITY_SPACING } from '../features/city/layout';
import { LazyMapView as MapView } from '../features/city/LazyMapView';
import { usePlayback } from '../features/city/usePlayback';
import { getWorld, useContent } from '../features/level/content';
import { useEngine } from '../features/engine/load';
import { hookGraph, runHook } from '../features/onboarding/hook';
import { buildPlacementQuestions, recommendStart, type PlacementStart } from '../features/onboarding/placement';
import { loadPrefs, savePrefs, type Prefs, type Why } from '../features/onboarding/prefs';
import { curriculum, record, usePlayer } from '../features/progress';
import { enableReminders } from '../features/reminders/runtime';
import { GOAL_CHOICES } from '../features/progress/viewModels';
import { BlockFace, Btn, Card, Chip, Txt } from '../features/ui/kit';
import { syncSoon } from '../features/sync/runtime';
import { telemetry } from '../features/telemetry';
import { C } from '../features/ui/theme';

const STEPS = ['hook', 'why', 'goal', 'placement', 'reminder'] as const;
type Step = (typeof STEPS)[number];

const WHY: { id: Why; label: string; detail: string }[] = [
  { id: 'interview', label: 'Interview prep', detail: 'I have a system design interview coming up.' },
  { id: 'work', label: 'Level up at work', detail: 'I want to design and discuss systems with more confidence.' },
  { id: 'curious', label: 'Just curious', detail: 'I like knowing how big apps work.' },
];

const REMINDERS: { time: string | null; label: string }[] = [
  { time: '08:00', label: 'Morning, 8:00' },
  { time: '12:30', label: 'Lunch, 12:30' },
  { time: '19:00', label: 'Evening, 19:00' },
  { time: '21:30', label: 'Night, 21:30' },
  { time: null, label: 'No reminder' },
];

export default function Onboarding() {
  const router = useRouter();
  const { state } = usePlayer();
  const [at, setAt] = useState(0);
  const step: Step = STEPS[at]!;
  const [prefs, setPrefs] = useState<Prefs>({ why: null, reminderTime: '19:00' });
  const [goal, setGoal] = useState<DailyGoalMinutes | null>(null);

  useEffect(() => {
    telemetry.track('onboarding_step', { step, step_number: at + 1 });
  }, [step, at]);

  useEffect(() => {
    void loadPrefs().then((p) => setPrefs((cur) => ({ why: p.why ?? cur.why, reminderTime: p.reminderTime ?? cur.reminderTime })));
  }, []);

  const finish = async (nextPrefs: Prefs = prefs) => {
    // Save the time, then ask the system for permission (native), so the first schedule already has the answer.
    await savePrefs(nextPrefs);
    const permission = await enableReminders(nextPrefs.reminderTime).catch(() => 'denied' as const);
    record({ name: 'onboarding-completed', type: 'OnboardingCompleted', dailyGoalMinutes: goal ?? state.settings.dailyGoalMinutes });
    telemetry.track('onboarding_completed', { daily_goal: goal ?? state.settings.dailyGoalMinutes, why: nextPrefs.why ?? 'skipped', reminder: nextPrefs.reminderTime !== null, reminder_permission: permission });
    void syncSoon('level');
    router.replace('/');
  };
  const next = () => (at + 1 >= STEPS.length ? void finish() : setAt(at + 1));
  // Skipping the reminder step means no reminder (and no permission prompt).
  const skip = () => (at + 1 >= STEPS.length ? void finish({ ...prefs, reminderTime: null }) : setAt(at + 1));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID="onboarding">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 6 }} accessibilityRole="progressbar" accessibilityLabel={`Step ${at + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => (
            <View key={s} style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: i <= at ? C.primary : C.sand }} />
          ))}
        </View>
        <Btn testID="onb-skip" small tone="sand" label="Skip" onPress={skip} accessibilityHint="Skips this step" />
      </View>
      <Txt testID="onb-step" style={{ paddingHorizontal: 16, fontSize: 13, fontWeight: '700', color: C.sub }}>{`Step ${at + 1} of ${STEPS.length}`}</Txt>

      {step === 'hook' && <HookStep onNext={next} />}
      {step === 'why' && (
        <WhyStep
          value={prefs.why}
          onPick={(why) => setPrefs((p) => ({ ...p, why }))}
          onNext={next}
        />
      )}
      {step === 'goal' && (
        <GoalStep
          value={goal ?? state.settings.dailyGoalMinutes}
          onPick={setGoal}
          onNext={() => {
            record({ name: 'onboarding-goal', type: 'DailyGoalChanged', dailyGoalMinutes: goal ?? state.settings.dailyGoalMinutes });
            next();
          }}
        />
      )}
      {step === 'placement' && <PlacementStep onNext={next} />}
      {step === 'reminder' && (
        <ReminderStep
          value={prefs.reminderTime}
          onPick={(reminderTime) => setPrefs((p) => ({ ...p, reminderTime }))}
          onFinish={() => void finish()}
        />
      )}
    </SafeAreaView>
  );
}

const Page = ({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) => (
  <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>{children}</ScrollView>
    <View style={{ padding: 16, alignItems: 'center' }}>{footer}</View>
  </View>
);
const H = ({ children }: { children: string }) => <Txt style={{ fontSize: 26, fontWeight: '800', lineHeight: 32 }}>{children}</Txt>;

// ---- (a) the 60-second hook ----

function HookStep({ onNext }: { onNext: () => void }) {
  const [second, setSecond] = useState(false);
  const [done, setDone] = useState(false);
  const [view, setView] = useState<'city' | 'map'>('city');
  const engine = useEngine();
  const run = useMemo(() => (engine ? runHook(engine, second) : null), [engine, second]);
  const layout = useMemo(() => layoutGraph(hookGraph(second), WIDE_CITY_SPACING), [second]);
  const { frameRef, frame, skip } = usePlayback(run?.result ?? null, () => setDone(true));
  const f = frame;
  const mood = !done ? 'running' : second ? 'pass' : 'fail';
  return (
    <Page footer={<Btn testID="onb-next" label="Next" onPress={onNext} />}>
      <H>Rush hour at the lemonade stand</H>
      <Txt style={{ lineHeight: 23 }}>
        {second
          ? 'Two kitchens, one Host gate. The gate splits the orders, so each kitchen cooks about half.'
          : 'Three big orders just landed at once, and there is only one Kitchen. Watch what happens to the Pips (each Pip is one order on its way).'}
      </Txt>
      <View style={{ height: 300, borderRadius: 16, overflow: 'hidden', backgroundColor: view === 'city' ? '#DDEBF2' : C.bg }} testID="hook-scene">
        {view === 'city' ? (
          <CityScene layout={layout} frameRef={frameRef} mood={mood} />
        ) : (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <MapView layout={layout} frame={f} width={340} />
          </View>
        )}
        <View style={{ position: 'absolute', top: 8, left: 8, gap: 6 }} pointerEvents="none">
          <Chip testID="hook-chip-errors" label="Failed orders" value={`${(f.errorRate * 100).toFixed(0)}%`} tone={f.errorRate > 0.01 ? 'bad' : undefined} />
          <Chip testID="hook-chip-kitchens" label="Kitchens" value={second ? '2' : '1'} />
        </View>
        <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', gap: 4, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 14, padding: 4 }}>
          {(['city', 'map'] as const).map((v) => (
            <Btn key={v} small testID={`hook-view-${v}`} label={v === 'city' ? 'City' : 'Map'} tone={view === v ? 'dark' : 'sand'} selected={view === v} onPress={() => setView(v)} />
          ))}
        </View>
      </View>
      <Txt testID="hook-status" accessibilityLiveRegion="polite" style={{ fontWeight: '700', color: done ? (second ? C.goodDark : C.badDark) : C.sub }}>
        {!done
          ? 'Orders are rushing in...'
          : second
            ? `Handled: ${((run?.errorRate ?? 0) * 100).toFixed(0)}% failed orders. Splitting the work between servers is called load balancing.`
            : `${((run?.errorRate ?? 0) * 100).toFixed(0)}% of orders failed. One Kitchen cannot cook this fast.`}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {!second && <Btn testID="hook-add-kitchen" label="Add a second kitchen" tone="good" onPress={() => { setDone(false); setSecond(true); }} />}
        {!done && <Btn testID="hook-skip-anim" small tone="sand" label="Skip the wait" onPress={skip} />}
      </View>
    </Page>
  );
}

// ---- (b) why are you here ----

function WhyStep({ value, onPick, onNext }: { value: Why | null; onPick: (w: Why) => void; onNext: () => void }) {
  return (
    <Page footer={<Btn testID="onb-next" label="Next" disabled={value === null} onPress={onNext} />}>
      <View style={{ alignItems: 'center' }}><BlockFace name="Wren" size={64} /></View>
      <H>Why are you here?</H>
      <Txt style={{ color: C.sub }}>This only shapes the tips you see. You can change your mind any time.</Txt>
      {WHY.map((w) => (
        <Pressable
          key={w.id}
          testID={`onb-why-${w.id}`}
          accessibilityRole="radio"
          accessibilityLabel={`${w.label}. ${w.detail}`}
          accessibilityState={{ selected: value === w.id }}
          onPress={() => onPick(w.id)}
        >
          <Card style={value === w.id ? { borderColor: C.primary, borderWidth: 2, borderBottomColor: C.primaryDark } : undefined}>
            <Txt style={{ fontSize: 18, fontWeight: '800' }}>{w.label}</Txt>
            <Txt style={{ color: C.sub }}>{w.detail}</Txt>
          </Card>
        </Pressable>
      ))}
    </Page>
  );
}

// ---- (c) daily goal ----

function GoalStep({ value, onPick, onNext }: { value: DailyGoalMinutes; onPick: (m: DailyGoalMinutes) => void; onNext: () => void }) {
  return (
    <Page footer={<Btn testID="onb-next" label="Next" onPress={onNext} />}>
      <H>Pick a daily goal</H>
      <Txt style={{ color: C.sub }}>A small goal you keep beats a big one you skip. Your streak grows when you reach it.</Txt>
      {GOAL_CHOICES.map((g) => (
        <Btn
          key={g.minutes}
          testID={`onb-goal-${g.minutes}`}
          label={`${g.label}: ${g.detail} a day`}
          tone={value === g.minutes ? 'primary' : 'sand'}
          selected={value === g.minutes}
          onPress={() => onPick(g.minutes)}
        />
      ))}
    </Page>
  );
}

// ---- (d) placement-lite ----

function PlacementStep({ onNext }: { onNext: () => void }) {
  const full = useContent();
  const questions = useMemo(() => (full ? buildPlacementQuestions(curriculum, full.level, 5) : []), [full]);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const i = answers.length;
  const result: PlacementStart | null = i >= questions.length ? recommendStart(questions, answers) : null;

  if (!full) {
    return (
      <Page footer={<Btn testID="onb-next" label="Skip" tone="sand" onPress={onNext} />}>
        <H>Where should you start?</H>
        <Txt testID="placement-loading">Getting the questions ready...</Txt>
      </Page>
    );
  }

  if (questions.length === 0) {
    return (
      <Page footer={<Btn testID="onb-next" label="Next" onPress={onNext} />}>
        <H>Where should you start?</H>
        <Txt>There are no placement questions yet. You will start at the beginning.</Txt>
      </Page>
    );
  }

  if (result) {
    const world = getWorld(result.worldId);
    const chapter = world?.chapters.find((c) => c.id === result.chapterId);
    return (
      <Page
        footer={
          <Btn
            testID="onb-next"
            label="Start there"
            onPress={() => {
              record({ name: 'onboarding-placement', type: 'PlacementCompleted', worldId: result.worldId, chapterId: result.chapterId });
              onNext();
            }}
          />
        }
      >
        <H>{`You got ${result.score} of ${result.total}`}</H>
        <Card testID="placement-result">
          <Txt style={{ color: C.sub, fontSize: 13, fontWeight: '700' }}>WE SUGGEST STARTING AT</Txt>
          <Txt style={{ fontSize: 20, fontWeight: '800' }}>{chapter?.title ?? result.chapterId}</Txt>
          <Txt style={{ color: C.sub }}>{world?.title ?? result.worldId}</Txt>
        </Card>
        <Txt style={{ color: C.sub }}>Earlier lessons stay open, so you can always go back. Nothing is hidden.</Txt>
      </Page>
    );
  }

  const q = questions[i]!;
  const answer = (pick: number | null) => setAnswers((a) => [...a, pick]);
  return (
    <Page footer={null}>
      <Txt testID="placement-progress" style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{`Question ${i + 1} of ${questions.length}`}</Txt>
      {q.context !== '' && (
        <Card>
          <Txt style={{ fontSize: 17, lineHeight: 25 }}>{q.context}</Txt>
        </Card>
      )}
      <Txt testID="placement-prompt" style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{q.prompt}</Txt>
      {q.choices.map((c, ci) => (
        <Btn key={ci} testID={`place-choice-${ci}`} tone="sand" label={c} onPress={() => answer(ci)} />
      ))}
      <Btn testID="place-unsure" small tone="dark" label="Not sure" onPress={() => answer(null)} />
    </Page>
  );
}

// ---- (e) reminder time ----

function ReminderStep({ value, onPick, onFinish }: { value: string | null; onPick: (t: string | null) => void; onFinish: () => void }) {
  return (
    <Page footer={<Btn testID="onb-finish" label="Finish" tone="good" onPress={onFinish} />}>
      <H>When should we nudge you?</H>
      <Txt testID="onb-remind-note" style={{ color: C.sub }}>{Platform.OS === 'web' ? 'On the web, the reminder shows on the Home screen. On the phone app it is a notification, and we never send one between 22:00 and 08:00.' : 'We will ask permission to send one reminder a day. We never send one between 22:00 and 08:00, and we stop if you keep ignoring them.'}</Txt>
      {REMINDERS.map((r) => (
        <Btn
          key={r.label}
          testID={`onb-remind-${r.time ? r.time.replace(':', '') : 'none'}`}
          label={r.label}
          tone={value === r.time ? 'primary' : 'sand'}
          selected={value === r.time}
          onPress={() => onPick(r.time)}
        />
      ))}
    </Page>
  );
}
