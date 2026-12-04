import type { CallResult, Entitlements } from '@stackopolis/api-client';
import { useEffect, useState } from 'react';
import { aiApi } from '../services/loader';
import { expeditionAccess, type ExpeditionAccess } from './unlock';

/** Asks the entitlement service once (when `enabled`) whether the player's plan includes Expeditions. */
export function useExpeditionAccess(enabled: boolean): ExpeditionAccess {
  const [ent, setEnt] = useState<CallResult<Entitlements> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void aiApi.getEntitlements().then(
      (r) => live && setEnt(r),
      () => live && setEnt({ ok: false, reason: 'offline' }),
    );
    return () => {
      live = false;
    };
  }, [enabled]);
  return expeditionAccess(ent);
}
