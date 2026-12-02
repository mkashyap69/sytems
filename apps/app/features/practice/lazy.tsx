// Thin wrappers that load the practice chunk on first use. Screens show a quiet blank while it loads. Everything the
// practice chunk holds is reached only through this file's dynamic import.
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { View } from 'react-native';

export type Practice = typeof import('./index');

let pending: Promise<Practice> | undefined;
/** Loads the practice chunk once. On native, Metro bundles it with the app and this resolves at once. */
export const loadPractice = (): Promise<Practice> => (pending ??= import('./index'));

const Blank = ({ id }: { id: string }) => <View testID={id} style={{ flex: 1 }} />;

function fromPractice<P extends object>(name: string, pick: (p: Practice) => ComponentType<P>, fallback?: (props: P) => ReactNode): (props: P) => React.JSX.Element {
  const Inner = lazy(() => loadPractice().then((p) => ({ default: pick(p) })));
  return function FromPractice(props: P) {
    return (
      <Suspense fallback={fallback ? fallback(props) : <Blank id={`${name}-loading`} />}>
        <Inner {...(props as React.JSX.IntrinsicAttributes & P)} />
      </Suspense>
    );
  };
}

export const LazyDojoHome = fromPractice('dojo', (p) => p.DojoHome);
export const LazyDrillScreen = fromPractice('drill', (p) => p.DrillScreen);
export const LazyGymScreen = fromPractice('gym', (p) => p.GymScreen);
export const LazyInterviewScreen = fromPractice('ai', (p) => p.InterviewScreen);
export const LazyGateScreen = fromPractice('gate', (p) => p.GateScreen);
export const LazyEstimationSprint = fromPractice('estimation', (p) => p.EstimationSprint);
export const LazyBossFrame = fromPractice('boss', (p) => p.BossFrame);
export const LazyAdaptivePlacement = fromPractice('placement', (p) => p.AdaptivePlacement);
export const LazyReadinessCard = fromPractice('readiness', (p) => p.ReadinessCard, () => <View testID="profile-readiness" />);
export const LazySprintScreen = fromPractice('sprint', (p) => p.SprintScreen);
