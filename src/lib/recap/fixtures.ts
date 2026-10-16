import type { MeRecap } from './recap';

/** A week with one busy day, for the recap's unit tests. Not shipped. */
export function sampleRecap(overrides: Partial<MeRecap> = {}): MeRecap {
	return {
		range: '7d',
		start: '2026-10-10',
		end: '2026-10-16',
		timezone: 'Europe/Lisbon',
		totals: { captures: 4, learned: 2, asked: 3, reviewed: 1, activeDays: 3, streakDays: 2 },
		previousTotals: {
			captures: 1,
			learned: 2,
			asked: 5,
			reviewed: 0,
			activeDays: 1,
			streakDays: 0
		},
		daily: [
			{ date: '2026-10-10', captures: 0, learned: 0, asked: 0, reviewed: 0 },
			{ date: '2026-10-11', captures: 1, learned: 0, asked: 1, reviewed: 0 },
			{ date: '2026-10-12', captures: 0, learned: 0, asked: 0, reviewed: 0 },
			{ date: '2026-10-13', captures: 0, learned: 0, asked: 0, reviewed: 0 },
			{ date: '2026-10-14', captures: 0, learned: 0, asked: 0, reviewed: 0 },
			{ date: '2026-10-15', captures: 2, learned: 1, asked: 2, reviewed: 1 },
			{ date: '2026-10-16', captures: 1, learned: 1, asked: 0, reviewed: 0 }
		],
		kinds: { preference: 1, decision: 1, fact: 0, note: 2 },
		highlights: [
			{
				kind: 'decision',
				refId: 'mem-secret',
				title: 'Move the clinic appointment to Thursday',
				date: '2026-10-15T09:00:00Z'
			},
			{
				kind: 'achievement',
				refId: 'first_capture',
				title: 'First capture',
				date: '2026-10-11T09:00:00Z'
			}
		],
		shareText:
			'My last 7 days on LuminaVault: 4 captures, 2 things learned, 3 questions asked, a 2-day streak.',
		...overrides
	};
}
