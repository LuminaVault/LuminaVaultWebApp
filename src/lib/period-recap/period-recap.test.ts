import { describe, expect, it } from 'vitest';
import {
	bucketName,
	cardDuration,
	currentRequest,
	deltaLabel,
	hourLabel,
	normalise,
	periodName,
	personaFor,
	playableCards,
	previousRequest,
	themesText,
	unavailableCopy,
	weekdayName,
	type PeriodRecap
} from './period-recap';
import { RecapPlayer } from './recap-player.svelte';
import { shareCardModel, shareFileName, statSlot } from './share-card';
import { periodRecap } from './fixtures';

describe('playableCards', () => {
	it('plays the server order', () => {
		expect(playableCards(periodRecap)).toEqual(periodRecap.order);
	});

	it('skips unknown kinds and kinds without a card', () => {
		const recap = {
			...periodRecap,
			order: ['intro', 'confetti', 'captures', 'peak', 'summary'],
			peak: undefined
		} as unknown as PeriodRecap;
		expect(playableCards(recap)).toEqual(['intro', 'captures', 'summary']);
	});

	it('plays nothing when unavailable', () => {
		expect(playableCards({ ...periodRecap, available: false })).toEqual([]);
	});
});

describe('words', () => {
	it('names periods, buckets, weekdays and hours', () => {
		expect(periodName({ period: 'year', year: 2026 })).toBe('2026');
		expect(periodName({ period: 'month', year: 2026, month: 3 })).toBe('March 2026');
		expect(bucketName('2026-03')).toBe('March');
		expect(bucketName('2026-03-14')).toBe('14 March');
		expect(weekdayName(6)).toBe('Saturday');
		expect(hourLabel(0)).toBe('12am');
		expect(hourLabel(12)).toBe('12pm');
		expect(hourLabel(23)).toBe('11pm');
		expect(personaFor('nightOwl').title).toBe('Night owl');
		expect(personaFor('lunchBreaker').title).toBe('All-day thinker');
	});

	it('says deltas both ways and stays quiet with nothing to compare', () => {
		expect(deltaLabel(52, 40)).toBe('+30%');
		expect(deltaLabel(30, 40)).toBe('−25%');
		expect(deltaLabel(40, 40)).toBe('Same as before');
		expect(deltaLabel(40, 0)).toBeNull();
	});

	it('scales bars to the tallest', () => {
		expect(normalise([0, 2, 4])).toEqual([0, 0.5, 1]);
		expect(normalise([0, 0])).toEqual([0, 0]);
	});

	it('uses the model sentence only when it is ready', () => {
		expect(themesText(periodRecap)).toEqual({
			headline: 'Night owl builder',
			sentence: 'You spent March building after dark.'
		});
		const pending = {
			...periodRecap,
			themes: { ...periodRecap.themes!, status: 'pending' as const }
		};
		expect(themesText(pending)).toEqual({
			headline: null,
			sentence: 'A month of zebrafish and side_project.'
		});
	});

	it('explains an unavailable recap', () => {
		expect(unavailableCopy('periodInFuture', { period: 'year' })).toBe(
			"That year hasn't started yet."
		);
		expect(unavailableCopy('beforeAccount', { period: 'month' })).toContain('before you joined');
		expect(unavailableCopy('notEnoughActivity', { period: 'month' })).toContain('this month');
	});
});

describe('requests', () => {
	it('defaults to the current local year or month', () => {
		const now = new Date(2026, 9, 16);
		expect(currentRequest('year', now)).toEqual({ period: 'year', year: 2026 });
		expect(currentRequest('month', now)).toEqual({ period: 'month', year: 2026, month: 10 });
	});

	it('steps back a period, across a year boundary', () => {
		expect(previousRequest({ period: 'year', year: 2026 })).toEqual({ period: 'year', year: 2025 });
		expect(previousRequest({ period: 'month', year: 2026, month: 1 })).toEqual({
			period: 'month',
			year: 2025,
			month: 12
		});
		expect(previousRequest({ period: 'month', year: 2026, month: 3 })).toEqual({
			period: 'month',
			year: 2026,
			month: 2
		});
	});
});

describe('RecapPlayer', () => {
	it('moves on when a card runs out, gives themes longer, and waits on the last card', () => {
		const seen: string[] = [];
		let finished = 0;
		const player = new RecapPlayer(['intro', 'themes', 'summary'], {
			onCard: (kind) => seen.push(kind),
			onFinish: () => (finished += 1)
		});
		player.tick(4900);
		expect(player.current).toBe('intro');
		expect(player.progress).toBeCloseTo(0.98);
		player.tick(200);
		expect(player.current).toBe('themes');
		player.tick(cardDuration('themes') - 100);
		expect(player.current).toBe('themes');
		player.tick(200);
		player.tick(10_000);
		expect(player.current).toBe('summary');
		expect(player.finished).toBe(true);
		player.tick(10_000);
		expect(finished).toBe(1);
		expect(seen).toEqual(['intro', 'themes', 'summary']);
	});

	it('holds while paused and moves by hand', () => {
		const player = new RecapPlayer(['intro', 'captures', 'peak']);
		player.pause();
		player.tick(60_000);
		expect(player.current).toBe('intro');
		player.resume();
		player.next();
		player.next();
		expect(player.segmentProgress(0)).toBe(1);
		expect(player.segmentProgress(2)).toBe(0);
		player.previous();
		player.previous();
		player.previous();
		expect(player.current).toBe('intro');
		expect(player.elapsed).toBe(0);
	});

	it('replays from the start', () => {
		const player = new RecapPlayer(['intro', 'summary']);
		player.next();
		player.next();
		expect(player.finished).toBe(true);
		player.restart();
		expect(player.finished).toBe(false);
		expect(player.current).toBe('intro');
	});
});

describe('share card', () => {
	it('carries numbers, the period and the persona, never tags, names or themes', () => {
		const model = shareCardModel(periodRecap);
		expect(model.eyebrow).toBe('My month in review');
		expect(model.title).toBe('March 2026');
		expect(model.persona).toBe('Night owl');
		expect(model.stats.map((s) => s.label)).toEqual([
			'memories',
			'questions asked',
			'day streak',
			'active days',
			'agent runs',
			'badges'
		]);
		expect(model.stats[0].value).toBe('52');
		const text = JSON.stringify(model);
		for (const secret of [
			'zebrafish',
			'side_project',
			'Quokka Lab',
			'daily-brief',
			'after dark',
			'First week'
		]) {
			expect(text).not.toContain(secret);
		}
	});

	it('says so far for a running year and names the file by period', () => {
		const running = {
			...periodRecap,
			period: 'year' as const,
			month: undefined,
			isComplete: false
		};
		expect(shareCardModel(running).eyebrow).toBe('My year so far');
		expect(shareFileName(running)).toBe('luminavault-recap-2026.png');
		expect(shareFileName(periodRecap)).toBe('luminavault-recap-2026-03.png');
	});

	it('lays stats out in two columns inside the card', () => {
		expect(statSlot(0)).toEqual({ x: 120, y: 820 });
		expect(statSlot(1)).toEqual({ x: 560, y: 820 });
		expect(statSlot(5).y).toBeLessThan(1600);
	});
});
