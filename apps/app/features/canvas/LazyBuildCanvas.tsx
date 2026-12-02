import { lazy, Suspense } from 'react';
import { Text, View } from 'react-native';
import type { BuildCanvasProps } from './BuildCanvas'; // type only: erased at build time
import { C, FONT } from '../ui/theme';
import { t } from '../i18n';

// The build canvas is used by levels and by the Daily Incident. Loading it with import() keeps it in one chunk of
// its own, instead of being hoisted into the code every page (Home included) downloads first.
const BuildCanvas = lazy(() => import('./BuildCanvas').then((m) => ({ default: m.BuildCanvas })));

export function LazyBuildCanvas(props: BuildCanvasProps) {
  return (
    <Suspense
      fallback={
        <View testID="build-loading" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.sub, fontFamily: FONT, fontSize: 14 }}>{t('common.lazyBuildCanvas.loadingTheBuildingSite')}</Text>
        </View>
      }
    >
      <BuildCanvas {...props} />
    </Suspense>
  );
}
