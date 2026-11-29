import { lazy, Suspense } from 'react';
import { CityPlaceholder } from '../../features/city/LazyCityScene';

const PipDevScreen = lazy(() => import('../../features/city/scene3d').then((m) => ({ default: m.PipDevScreen })));

/** Dev route: Pip large, with a button per clip and per face. The 3D code loads after the route shows. */
export default function PipDev() {
  return (
    <Suspense fallback={<CityPlaceholder />}>
      <PipDevScreen />
    </Suspense>
  );
}
