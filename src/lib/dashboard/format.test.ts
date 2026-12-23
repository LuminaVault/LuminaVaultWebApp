import { describe, expect, it } from 'vitest';
import { cardValue, failedState, loadedState, loadingState } from './card-state';
import { formatTokenCount, friendlyLoadError, powerLevelProgress } from './format';
import { APIError } from '#lib/api/errors.js';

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

describe('friendlyLoadError', () => {
	function httpError(status: number, body: unknown) {
		return APIError.httpError(status, new TextEncoder().encode(JSON.stringify(body)));
	}

	it('surfaces what the server actually said about a 500', () => {
		// The whole point. A page that swallows this shows "Could not load."
		// while the server is telling you a column does not exist.
		const error = httpError(500, { error: { code: 'db_error', message: 'relation missing' } });

		expect(friendlyLoadError(error)).toBe('relation missing');
	});

	it('falls back to the status when a 500 carries no structured body', () => {
		expect(friendlyLoadError(httpError(500, {}))).toBe('Server error (500).');
	});

	it('says what a bare rate limit means rather than repeating the server wording', () => {
		expect(friendlyLoadError(APIError.rateLimited(19))).toBe(
			'Too many requests. Try again in 19 seconds.'
		);
		expect(friendlyLoadError(APIError.rateLimited(1))).toBe(
			'Too many requests. Try again in 1 second.'
		);
		expect(friendlyLoadError(APIError.rateLimited(null))).toBe(
			'Too many requests. Try again in a minute.'
		);
		expect(friendlyLoadError(APIError.rateLimited(280))).toBe(
			'Too many requests. Try again in 5 minutes.'
		);
	});

	it('speaks of today only when the wait is a daily one', () => {
		expect(friendlyLoadError(APIError.rateLimited(40_000))).toBe(
			"You've hit today's limit. Try again later."
		);
	});

	it('uses the caller-supplied fallback only when nothing else is known', () => {
		// Each surface names its own noun — "Could not load more." reads wrong
		// on the Today page and "Could not load today." reads wrong on a feed.
		expect(friendlyLoadError({ nope: true }, 'Could not load more.')).toBe('Could not load more.');
		expect(friendlyLoadError(null)).toBe("Couldn't load.");
	});

	it('still prefers a plain Error message over the fallback', () => {
		expect(friendlyLoadError(new Error('offline'), 'Could not load more.')).toBe('offline');
	});
});
