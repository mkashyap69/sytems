import { NODE_KINDS } from '@stackopolis/sim-engine';
import { describe, expect, it } from 'vitest';
import { KIND_DATA } from './registryData';

describe('KIND_DATA', () => {
  it('matches the engine registry', () => {
    expect(Object.keys(KIND_DATA).sort()).toEqual(Object.keys(NODE_KINDS).sort());
    for (const [k, info] of Object.entries(NODE_KINDS)) {
      const d = KIND_DATA[k as keyof typeof KIND_DATA];
      expect({ plainName: d.plainName, realName: d.realName, rank: d.rank, allowedTargets: [...d.allowedTargets] }).toEqual({
        plainName: info.plainName, realName: info.realName, rank: info.rank, allowedTargets: [...info.allowedTargets],
      });
    }
  });
});
