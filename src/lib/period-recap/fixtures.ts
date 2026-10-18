import type { PeriodRecap } from './period-recap.js';

/** A finished March with every card and written themes. Test-only. */
export const periodRecap: PeriodRecap = {
	period: 'month',
	year: 2026,
	month: 3,
	start: '2026-03-01',
	end: '2026-03-31',
	timezone: 'Europe/Lisbon',
	isComplete: true,
	available: true,
	order: [
		'intro',
		'captures',
		'peak',
		'rhythm',
		'topics',
		'chats',
		'skills',
		'streak',
		'achievements',
		'themes',
		'summary'
	],
	captures: {
		captures: 40,
		learned: 12,
		previousCaptures: 30,
		previousLearned: 10,
		series: [{ key: '2026-03-01', count: 3 }],
		byKind: []
	},
	peak: {
		busiest: { key: '2026-03-14', count: 9 },
		weekdayCounts: [1, 2, 3, 4, 5, 9, 1],
		busiestWeekday: 6
	},
	rhythm: { hourCounts: Array.from({ length: 24 }, () => 1), peakHour: 22, persona: 'nightOwl' },
	topics: {
		topTags: [
			{ label: 'zebrafish', count: 14 },
			{ label: 'side_project', count: 6 }
		],
		topSpace: { label: 'Quokka Lab', count: 20 }
	},
	chats: { conversations: 5, messagesSent: 30, previousMessagesSent: 20 },
	skills: { runs: 8, topSkill: { label: 'daily-brief', count: 6 } },
	streak: {
		longestDays: 6,
		longestStart: '2026-03-10',
		longestEnd: '2026-03-15',
		activeDays: 18,
		totalDays: 31
	},
	achievements: {
		unlocked: 1,
		items: [{ key: 'first_week', title: 'First week', unlockedAt: '2026-03-08T10:00:00Z' }]
	},
	themes: {
		status: 'ready',
		headline: 'Night owl builder',
		sentence: 'You spent March building after dark.',
		themes: ['zebrafish'],
		fallbackSentence: 'A month of zebrafish and side_project.'
	},
	shareText: 'My March 2026 on LuminaVault: 52 memories.',
	generatedAt: '2026-04-01T09:00:00Z'
};
