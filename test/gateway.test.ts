import { describe, expect, it } from 'vitest';
import { simulateGateway } from '../src/gateway/simulated.js';

describe('simulateGateway', () => {
  it.each([
    ['4000000000000001', 'approved', 2_000, 4_400],
    ['4000000000000002', 'declined', 2_000, 4_400],
    ['4000000000000003', 'approved', 30_000, 39_000],
    ['4000000000000004', 'declined', 30_000, 39_000],
    ['4000000000009999', 'declined', 2_000, 4_400],
    ['0001000000000000', 'declined', 2_000, 4_400],
  ])('%s: %s, de %i a %i ms', (card, outcome, minMs, maxMs) => {
    expect(simulateGateway(card, () => 0)).toEqual({ outcome, delayMs: minMs });
    const slowest = simulateGateway(card, () => 1 - Number.EPSILON);
    expect(slowest.outcome).toBe(outcome);
    expect(slowest.delayMs).toBeGreaterThan(maxMs - 1);
    expect(slowest.delayMs).toBeLessThanOrEqual(maxMs);
  });
});
