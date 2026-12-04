// Eager-side doors to the community chunk (see ./index). Route files and the level's Build beat use these, so the
// whole community UI loads as one async chunk and none of it lands in the first-paint bundle.
import { lazy, Suspense, type ComponentType } from 'react';
import { Text, View } from 'react-native';
import { t } from '../i18n';
import { C } from '../ui/theme';

type Chunk = typeof import('./index');

let pending: Promise<Chunk> | undefined;
const load = (): Promise<Chunk> => (pending ??= import('./index'));

function Loading() {
  return (
    <View testID="community-loading" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>
      <Text style={{ color: C.sub, fontSize: 14 }}>{t('community.lazy.loading')}</Text>
    </View>
  );
}

/** A route component that loads the named screen on first use. */
export function communityScreen<K extends keyof Chunk>(name: K): () => React.JSX.Element {
  const Inner = lazy(() => load().then((m) => ({ default: m[name] as unknown as ComponentType })));
  return function CommunityScreen() {
    return (
      <Suspense fallback={<Loading />}>
        <Inner />
      </Suspense>
    );
  };
}

const InnerSave = lazy(() => load().then((m) => ({ default: m.SaveDesign })));
type SaveProps = React.ComponentProps<Chunk['SaveDesign']>;

/** "Save this design", loaded when a build result is shown. */
export function SaveDesign(props: SaveProps) {
  return (
    <Suspense fallback={null}>
      <InnerSave {...props} />
    </Suspense>
  );
}

const InnerShare = lazy(() => load().then((m) => ({ default: m.ShareCard })));
type ShareProps = React.ComponentProps<Chunk['ShareCard']>;

/** A share card, loaded when it is first shown. */
export function ShareCard(props: ShareProps) {
  return (
    <Suspense fallback={null}>
      <InnerShare {...props} />
    </Suspense>
  );
}

const InnerLeaguePreview = lazy(() => load().then((m) => ({ default: m.LeaguePreview })));

/** Profile's top-five league card, loaded on first render so the league code stays out of the first download. */
export function LeaguePreview() {
  return (
    <Suspense fallback={null}>
      <InnerLeaguePreview />
    </Suspense>
  );
}
