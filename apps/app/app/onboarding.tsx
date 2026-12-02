// First launch (docs/01 section 8): the 60-second hook, why, daily goal, adaptive placement, reminder time.
// Every step has a Skip button. Nothing here needs an account.
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DailyGoalMinutes } from '@stackopolis/game-core/core';
import { LazyCityScene as CityScene } from '../features/city/LazyCityScene';
import { layoutGraph, WIDE_CITY_SPACING } from '../features/city/layout';
import { LazyMapView as MapView } from '../features/city/LazyMapView';
import { usePlayback } from '../features/city/usePlayback';
import { useEngine } from '../features/engine/load';
import { hookGraph, runHook } from '../features/onboarding/hook';
import { LazyAdaptivePlacement } from '../features/practice/lazy';
import { loadPrefs, savePrefs, type Prefs, type Why } from '../features/onboarding/prefs';
import { record, usePlayer } from '../features/progress';
import { enableReminders, syncSoon } from '../features/services/loader';
import { GOAL_CHOICES } from '../features/progress/viewModels';
import { BlockFace, Btn, Card, Chip, Txt } from '../features/ui/kit';
import { telemetry } from '../features/telemetry';
import { C } from '../features/ui/theme';
import { t } from '../features/i18n';
import '../generated/i18n/ns/onboarding';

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
        <View style={{ flex: 1, flexDirection: 'row', gap: 6 }} accessibilityRole="progressbar" accessibilityLabel={t('onboarding.stepOf', { v1: at + 1, length: STEPS.length })}>
          {STEPS.map((s, i) => (
            <View key={s} style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: i <= at ? C.primary : C.sand }} />
          ))}
        </View>
        <Btn testID="onb-skip" small tone="sand" label={t('onboarding.skip')} onPress={skip} accessibilityHint={t('onboarding.skipsThisStep')} />
      </View>
      <Txt testID="onb-step" style={{ paddingHorizontal: 16, fontSize: 13, fontWeight: '700', color: C.sub }}>{t('onboarding.stepOf', { v1: at + 1, length: STEPS.length })}</Txt>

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
    <Page footer={<Btn testID="onb-next" label={t('onboarding.next')} onPress={onNext} />}>
      <H>{t('onboarding.rushHourAtTheLemonade')}</H>
      <Txt style={{ lineHeight: 23 }}>
        {second
          ? t('onboarding.twoKitchensOneHostGate')
          : t('onboarding.threeBigOrdersJustLanded')}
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
          <Chip testID="hook-chip-errors" label={t('onboarding.failedOrders')} value={`${(f.errorRate * 100).toFixed(0)}%`} tone={f.errorRate > 0.01 ? 'bad' : undefined} />
          <Chip testID="hook-chip-kitchens" label={t('onboarding.kitchens')} value={second ? '2' : '1'} />
        </View>
        <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', gap: 4, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 14, padding: 4 }}>
          {(['city', 'map'] as const).map((v) => (
            <Btn key={v} small testID={`hook-view-${v}`} label={v === 'city' ? t('onboarding.city') : t('onboarding.map')} tone={view === v ? 'dark' : 'sand'} selected={view === v} onPress={() => setView(v)} />
          ))}
        </View>
      </View>
      <Txt testID="hook-status" accessibilityLiveRegion="polite" style={{ fontWeight: '700', color: done ? (second ? C.goodDark : C.badDark) : C.sub }}>
        {!done
          ? t('onboarding.ordersAreRushingIn')
          : second
            ? t('onboarding.handledFailedOrdersSplittingTh', { v1: ((run?.errorRate ?? 0) * 100).toFixed(0) })
            : t('onboarding.ofOrdersFailedOneKitchen', { v1: ((run?.errorRate ?? 0) * 100).toFixed(0) })}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {!second && <Btn testID="hook-add-kitchen" label={t('onboarding.addASecondKitchen')} tone="good" onPress={() => { setDone(false); setSecond(true); }} />}
        {!done && <Btn testID="hook-skip-anim" small tone="sand" label={t('onboarding.skipTheWait')} onPress={skip} />}
      </View>
    </Page>
  );
}

// ---- (b) why are you here ----

function WhyStep({ value, onPick, onNext }: { value: Why | null; onPick: (w: Why) => void; onNext: () => void }) {
  return (
    <Page footer={<Btn testID="onb-next" label={t('onboarding.next')} disabled={value === null} onPress={onNext} />}>
      <View style={{ alignItems: 'center' }}><BlockFace name="Wren" size={64} /></View>
      <H>{t('onboarding.whyAreYouHere')}</H>
      <Txt style={{ color: C.sub }}>{t('onboarding.thisOnlyShapesTheTips')}</Txt>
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
    <Page footer={<Btn testID="onb-next" label={t('onboarding.next')} onPress={onNext} />}>
      <H>{t('onboarding.pickADailyGoal')}</H>
      <Txt style={{ color: C.sub }}>{t('onboarding.aSmallGoalYouKeep')}</Txt>
      {GOAL_CHOICES.map((g) => (
        <Btn
          key={g.minutes}
          testID={`onb-goal-${g.minutes}`}
          label={t('onboarding.aDay', { label: g.label, detail: g.detail })}
          tone={value === g.minutes ? 'primary' : 'sand'}
          selected={value === g.minutes}
          onPress={() => onPick(g.minutes)}
        />
      ))}
    </Page>
  );
}

// ---- (d) adaptive placement ----

// The quiz pieces load when this step opens (the practice chunk), so the first screens stay light.
function PlacementStep({ onNext }: { onNext: () => void }) {
  return <LazyAdaptivePlacement onNext={onNext} />;
}

// ---- (e) reminder time ----

function ReminderStep({ value, onPick, onFinish }: { value: string | null; onPick: (t: string | null) => void; onFinish: () => void }) {
  return (
    <Page footer={<Btn testID="onb-finish" label={t('onboarding.finish')} tone="good" onPress={onFinish} />}>
      <H>{t('onboarding.whenShouldWeNudgeYou')}</H>
      <Txt testID="onb-remind-note" style={{ color: C.sub }}>{Platform.OS === 'web' ? t('onboarding.onTheWebTheReminder') : t('onboarding.weWillAskPermissionTo')}</Txt>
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
