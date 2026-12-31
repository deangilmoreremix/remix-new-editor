import { describe, expect, it } from 'vitest';
import { grantSpend, spendCeilings } from '../src/spendPolicy';
import { isSpendAuthorization } from '../src/protocol';

const on = { POSTMILL_BRIDGE_PAID_GENERATION: '1', POSTMILL_BRIDGE_MAX_JOBS: '20', POSTMILL_BRIDGE_MAX_SPEND_USD: '10' };

describe('spend policy', () => {
  it('is off unless the flag is exactly "1" and both ceilings are valid', () => {
    expect(spendCeilings({})).toBeNull();
    expect(spendCeilings({ ...on, POSTMILL_BRIDGE_PAID_GENERATION: 'true' })).toBeNull();
    expect(spendCeilings({ ...on, POSTMILL_BRIDGE_PAID_GENERATION: '0' })).toBeNull();
    for (const jobs of [undefined, '', '0', '-3', '2.5', 'many']) expect(spendCeilings({ ...on, POSTMILL_BRIDGE_MAX_JOBS: jobs })).toBeNull();
    for (const usd of [undefined, '', '0', '-1', 'abc', 'Infinity']) expect(spendCeilings({ ...on, POSTMILL_BRIDGE_MAX_SPEND_USD: usd })).toBeNull();
    expect(spendCeilings(on)).toEqual({ maxJobs: 20, maxSpendUsd: 10 });
  });

  it('grants the request clamped to the ceilings, with the given id, as a valid SpendAuthorization', () => {
    const g = grantSpend(on, { maxJobs: 8, maxSpendUsd: 2.5 }, 'tok1');
    expect(g).toEqual({ approved: true, maxJobs: 8, maxSpendUsd: 2.5, authorizationId: 'tok1' });
    expect(isSpendAuthorization(g)).toBe(true);
    expect(grantSpend(on, { maxJobs: 500, maxSpendUsd: 500 }, 't')).toMatchObject({ maxJobs: 20, maxSpendUsd: 10 });
  });

  it('rounds to whole cents and refuses less than a cent', () => {
    expect(grantSpend(on, { maxJobs: 1, maxSpendUsd: 0.1 + 0.2 }, 't')?.maxSpendUsd).toBe(0.3);
    expect(grantSpend(on, { maxJobs: 1, maxSpendUsd: 0.004 }, 't')).toBeNull();
  });

  it('never grants from anything that is not a plain valid request, or with the policy off', () => {
    for (const bad of [undefined, null, 'x', 7, [], {}, { maxJobs: 0, maxSpendUsd: 1 }, { maxJobs: 1.5, maxSpendUsd: 1 }, { maxJobs: 1, maxSpendUsd: 0 }, { maxJobs: 1, maxSpendUsd: Infinity }, { maxJobs: '1', maxSpendUsd: 1 }, { maxJobs: 1, maxSpendUsd: NaN }]) {
      expect(grantSpend(on, bad, 't')).toBeNull();
    }
    expect(grantSpend({}, { maxJobs: 1, maxSpendUsd: 1 }, 't')).toBeNull();
  });

  it('ignores approved and authorizationId in the request: the id is always the one the server passes', () => {
    expect(grantSpend(on, { approved: false, maxJobs: 2, maxSpendUsd: 1, authorizationId: 'forged' }, 'real')).toEqual({ approved: true, maxJobs: 2, maxSpendUsd: 1, authorizationId: 'real' });
  });
});
