import { describe, expect, it } from 'vitest';
import { humanizeLabel, messageOrigin, proactiveCaption } from './proactive';

describe('messageOrigin', () => {
	it('is proactive only when the wire says exactly that', () => {
		expect(messageOrigin('proactive')).toBe('proactive');
		expect(messageOrigin('reply')).toBe('reply');
		expect(messageOrigin(undefined)).toBe('reply');
		expect(messageOrigin(null)).toBe('reply');
		expect(messageOrigin('broadcast')).toBe('reply');
		expect(messageOrigin('PROACTIVE')).toBe('reply');
	});
});

describe('proactiveCaption', () => {
	const at = '2026-09-23T07:00:00Z';

	it('captions nothing on an ordinary reply', () => {
		expect(proactiveCaption({ origin: 'reply', sourceLabel: 'daily-brief', createdAt: at })).toBe(
			null
		);
		expect(proactiveCaption({ sourceLabel: 'daily-brief' })).toBeNull();
	});

	it('gives the briefing its local time', () => {
		expect(
			proactiveCaption({ origin: 'proactive', sourceLabel: 'daily-brief', createdAt: at }, 'UTC')
		).toBe('Briefing · 07:00');
		expect(
			proactiveCaption(
				{ origin: 'proactive', sourceLabel: 'daily-brief', createdAt: at },
				'Europe/Lisbon'
			)
		).toBe('Briefing · 08:00');
		expect(
			proactiveCaption(
				{ origin: 'proactive', sourceLabel: 'daily-brief', createdAt: '2026-09-23T21:05:00Z' },
				'America/Los_Angeles'
			)
		).toBe('Briefing · 14:05');
	});

	it('drops the time when there is none to show', () => {
		expect(proactiveCaption({ origin: 'proactive', sourceLabel: 'daily-brief' })).toBe('Briefing');
		expect(
			proactiveCaption({ origin: 'proactive', sourceLabel: 'daily-brief', createdAt: 'nonsense' })
		).toBe('Briefing');
	});

	it('calls any job a standing task', () => {
		expect(proactiveCaption({ origin: 'proactive', sourceLabel: 'job-weather-watch' })).toBe(
			'Standing task'
		);
		expect(proactiveCaption({ origin: 'proactive', sourceLabel: 'job' })).toBe('Standing task');
	});

	it('names any other skill', () => {
		expect(proactiveCaption({ origin: 'proactive', sourceLabel: 'inbox-triage' })).toBe(
			'From Inbox triage'
		);
		expect(proactiveCaption({ origin: 'proactive', sourceLabel: 'jobs_digest' })).toBe(
			'From Jobs digest'
		);
		expect(proactiveCaption({ origin: 'proactive', sourceLabel: null })).toBe('From Hermie');
		expect(proactiveCaption({ origin: 'proactive', sourceLabel: '  ' })).toBe('From Hermie');
	});
});

describe('humanizeLabel', () => {
	it('turns a skill name into words', () => {
		expect(humanizeLabel('daily-brief')).toBe('Daily brief');
		expect(humanizeLabel('a--b__c')).toBe('A b c');
	});
});
