import { describe, expect, it } from 'vitest';
import { cardValue, failedState, loadedState, loadingState } from './card-state';
import { formatTokenCount, powerLevelProgress } from './format';

describe('card-state', () => {
	it('extracts loaded value', () => {
		expect(cardValue(loadedState(42))).toBe(42);
		expect(cardValue(loadingState())).toBeUndefined();
		expect(cardValue(failedState('nope'))).toBeUndefined();
	});
});

describe('powerLevelProgress', () => {
	it('computes XP arc fraction like iOS', () => {
		// Level 2 spans XP 1..4; at XP 2.5 → 50% through level 2
		expect(powerLevelProgress(2, 2)).toBeCloseTo(0.333, 2);
		expect(powerLevelProgress(1, 0)).toBe(0);
	});
});

describe('formatTokenCount', () => {
	it('abbreviates large counts', () => {
		expect(formatTokenCount(1500)).toBe('1.5k');
		expect(formatTokenCount(2_500_000)).toBe('2.5M');
	});
});
