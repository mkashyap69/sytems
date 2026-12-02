import { lazy, Suspense } from 'react';
import { View } from 'react-native';
import type { MapViewProps } from './MapView';
import { t } from '../i18n';

// The Map view draws with react-native-svg, which no Home screen needs: it loads as its own chunk.
const MapView = lazy(() => import('./MapView').then((m) => ({ default: m.MapView })));

export function LazyMapView(props: MapViewProps) {
  return (
    <Suspense fallback={<View testID="map-loading" style={{ width: props.width, height: Math.round(props.width * 0.5) }} accessibilityLabel={t('common.lazyMapView.loadingTheMap')} />}>
      <MapView {...props} />
    </Suspense>
  );
}
