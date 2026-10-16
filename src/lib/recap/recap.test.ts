/**
 * The recap's arithmetic and its dates.
 *
 * The date tests run west of Greenwich on purpose. `start`/`end` are local
 * calendar days, and the trap is parsing `2026-10-09` with `new Date(…)`,
 * which is UTC midnight — the evening of the 8th in Los Angeles. A test run
 * in Lisbon or UTC would pass with that bug in place.
 */

process.env.TZ = 'America/Los_Angeles';

import { describe, expect, it } from 'vitest';
import { sampleRecap } from './fixtures';
import {
	dayAriaLabel,
	dayTotal,
	deltaHint,
	formatDay,
	formatDelta,
	formatRange,
	highlightIsMemory,
	highlightLabel,
	parseLocalDate,
	rangeTitle,
	stackedBars
} from './recap';

describe('local dates', () => {
	it('is really running somewhere a UTC parse would shift the day', () => {
		expect(new Date('2026-10-09').getDate()).toBe(8);
	});

	it('parses a yyyy-MM-dd as that calendar day', () => {
		const date = parseLocalDate('2026-10-09');
		expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 9, 9]);
	});

	it('formats the range from the days the server sent, not a day early', () => {
		expect(formatRange('2026-10-09', '2026-10-15', 'en-US')).toBe('Oct 9 – Oct 15');
	});

	it('names the years only when the range spans two', () => {
		expect(formatRange('2025-12-20', '2026-01-18', 'en-US')).toBe('Dec 20, 2025 – Jan 18, 2026');
	});

	it('labels a selected day with its weekday', () => {
		expect(formatDay('2026-10-12', 'en-US')).toBe('Mon, Oct 12');
	});
});

describe('deltas', () => {
	it('signs a change with a real minus', () => {
		expect(formatDelta(4, 1)).toEqual({ text: '+3', direction: 'up' });
		expect(formatDelta(3, 5)).toEqual({ text: '−2', direction: 'down' });
		expect(formatDelta(2, 2)).toEqual({ text: '0', direction: 'flat' });
	});

	it('says what it is compared against', () => {
		expect(deltaHint(4, 1, '7d')).toBe('+3 vs previous 7 days');
		expect(deltaHint(3, 5, '30d')).toBe('−2 vs previous 30 days');
		expect(deltaHint(2, 2, '7d')).toBe('Same as previous 7 days');
	});

	it('titles the range', () => {
		expect(rangeTitle('7d')).toBe('Last 7 days');
		expect(rangeTitle('30d')).toBe('Last 30 days');
	});
});

describe('stackedBars', () => {
	const recap = sampleRecap();

	it('draws one bar per day, the busiest day full height', () => {
		const bars = stackedBars(recap.daily, 70, 100, 0);
		expect(bars).toHaveLength(7);
		const busiest = bars[5];
		expect(busiest.total).toBe(6);
		expect(busiest.segments[busiest.segments.length - 1].y).toBeCloseTo(0);
		expect(busiest.segments.reduce((sum, s) => sum + s.height, 0)).toBeCloseTo(100);
		expect(busiest.x).toBeCloseTo(50);
		expect(busiest.width).toBeCloseTo(10);
	});

	it('stacks captures at the bottom and leaves empty days empty', () => {
		const bars = stackedBars(recap.daily, 70, 100);
		expect(bars[5].segments.map((s) => s.key)).toEqual([
			'captures',
			'learned',
			'asked',
			'reviewed'
		]);
		expect(bars[5].segments[0].y + bars[5].segments[0].height).toBeCloseTo(100);
		expect(bars[0].segments).toEqual([]);
	});

	it('does not divide by zero on an empty week', () => {
		const empty = recap.daily.map((day) => ({
			...day,
			captures: 0,
			learned: 0,
			asked: 0,
			reviewed: 0
		}));
		expect(stackedBars(empty, 70, 100).every((bar) => bar.segments.length === 0)).toBe(true);
		expect(stackedBars([], 70, 100)).toEqual([]);
	});

	it('sums a day', () => {
		expect(dayTotal(recap.daily[5])).toBe(6);
	});
});

describe('labels', () => {
	it('gives every bar an accessible name with its numbers', () => {
		expect(dayAriaLabel(sampleRecap().daily[5], 'en-US')).toBe(
			'Thu, Oct 15: 2 captures, 1 learned, 2 asked, 1 reviewed'
		);
	});

	it('links memory highlights and not achievements', () => {
		const [decision, achievement] = sampleRecap().highlights;
		expect(highlightIsMemory(decision)).toBe(true);
		expect(highlightIsMemory(achievement)).toBe(false);
		expect(highlightLabel('mostRevisited')).toBe('Most revisited');
		expect(highlightLabel('somethingNew')).toBe('Highlight');
	});
});
