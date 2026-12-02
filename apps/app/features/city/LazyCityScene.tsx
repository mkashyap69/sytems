import { lazy, Suspense } from 'react';
import { Text, View } from 'react-native';
import type { CitySceneProps } from './CityScene';  // type only: erased at build time
import { C, FONT } from '../ui/theme';
import { t } from '../i18n';

// The 3D scene (three.js, react-three-fiber) is big, so it is its own chunk that loads after the screen shows.
// Metro on native bundles it with the app and resolves CityScene.native.tsx; the import() still type-checks and works.
const CityScene = lazy(() => import('./scene3d').then((m) => ({ default: m.CityScene })));

/** Shown while the 3D chunk loads: a quiet sky-coloured block with a label. The Map toggle stays usable. */
export function CityPlaceholder() {
  return (
    <View testID="city-loading" style={{ flex: 1, backgroundColor: '#DDEBF2', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={t('common.lazyCityScene.loadingTheCity')}>
      <Text style={{ color: C.sub, fontFamily: FONT, fontSize: 14 }}>{t('common.lazyCityScene.loadingTheCity2')}</Text>
    </View>
  );
}

export function LazyCityScene(props: CitySceneProps) {
  return (
    <Suspense fallback={<CityPlaceholder />}>
      <CityScene {...props} />
    </Suspense>
  );
}
