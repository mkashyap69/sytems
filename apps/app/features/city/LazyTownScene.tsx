import { lazy, Suspense } from 'react';
import { Text, View } from 'react-native';
import type { TownSceneProps } from '../town/TownScene'; // type only: erased at build time
import { C, FONT } from '../ui/theme';

// Same rule as the City: the Town's 3D code is part of the lazy scene3d chunk, never of Home's bundle.
const TownScene = lazy(() => import('./scene3d').then((m) => ({ default: m.TownScene })));

export function LazyTownScene(props: TownSceneProps) {
  return (
    <Suspense
      fallback={
        <View testID="town-loading" style={{ flex: 1, backgroundColor: '#DDEBF2', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Loading the town">
          <Text style={{ color: C.sub, fontFamily: FONT, fontSize: 14 }}>Loading the town...</Text>
        </View>
      }
    >
      <TownScene {...props} />
    </Suspense>
  );
}
