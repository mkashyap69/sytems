import { lazy, Suspense } from 'react';
import type { SharePayload } from '@stackopolis/game-core';

// Loaded on demand (when a player opens a share card), so it stays out of the code every page downloads first.
const Card = lazy(() => import('./ShareCard').then((m) => ({ default: m.ShareCard })));

export function LazyShareCard(props: { payload: SharePayload; testID?: string }) {
  return (
    <Suspense fallback={null}>
      <Card {...props} />
    </Suspense>
  );
}
