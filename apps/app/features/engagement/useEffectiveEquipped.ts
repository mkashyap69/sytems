import { useMemo } from 'react';
import { usePlayer } from '../progress';
import { effectiveEquipped, useEquipped, type Equipped } from './equipped';

/** The skin and hat to draw: what is equipped on this device and also owned by the current player. */
export function useEffectiveEquipped(): Equipped {
  const equipped = useEquipped();
  const { state } = usePlayer();
  return useMemo(() => effectiveEquipped(equipped, state), [equipped, state.inventory]); // eslint-disable-line react-hooks/exhaustive-deps
}
