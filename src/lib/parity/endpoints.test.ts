import { describe, expect, it } from 'vitest';
import { parityEndpoints, queryString } from './endpoints';

describe('queryString', () => {
	it('sends a space as %20 and a plus sign as %2B, never "+"', () => {
		expect(queryString(new URLSearchParams({ query: 'note taking', q: 'a+b' }))).toBe(
			'query=note%20taking&q=a%2Bb'
		);
	});
});

describe('parityEndpoints', () => {
	it('builds graph query params only when present', () => {
		expect(
			parityEndpoints.brain.graph({
				limit: 200,
				includeWikiPages: true,
				kinds: ['wikilink', 'semantic']
			})
		).toBe('/v1/memory/graph?limit=200&include_wiki_pages=true&kinds=wikilink%2Csemantic');
		expect(parityEndpoints.brain.graph()).toBe('/v1/memory/graph');
	});

	it('escapes vault paths and file list filters', () => {
		expect(
			parityEndpoints.vault.files({ space: 'work notes', q: 'meeting notes', limit: 50 })
		).toBe('/v1/vault/files?space=work%20notes&q=meeting%20notes&limit=50');
		// A space in a query is %20, never "+": the server reads "+" as a plus.
		expect(parityEndpoints.vault.upload('inbox/My Note.md')).toBe(
			'/v1/vault/files?path=inbox%2FMy%20Note.md'
		);
		expect(parityEndpoints.vault.upload('inbox/café 日本.md')).toBe(
			'/v1/vault/files?path=inbox%2Fcaf%C3%A9%20%E6%97%A5%E6%9C%AC.md'
		);
		expect(parityEndpoints.vault.history('inbox/My Note.md')).toBe(
			'/v1/vault/history?path=inbox%2FMy%20Note.md'
		);
		expect(parityEndpoints.vault.version('abc', 'a+b c.md')).toBe(
			'/v1/vault/versions/abc?path=a%2Bb%20c.md'
		);
		// In the URL path each segment is escaped on its own and "/" stays.
		expect(parityEndpoints.vault.file('My Folder/café 日本.md')).toBe(
			'/v1/vault/files/My%20Folder/caf%C3%A9%20%E6%97%A5%E6%9C%AC.md'
		);
		expect(parityEndpoints.vault.replace('My Folder/My Note.md')).toBe(
			'/v1/vault/files/My%20Folder/My%20Note.md'
		);
		expect(parityEndpoints.vault.file('notes/today + tomorrow.md')).toBe(
			'/v1/vault/files/notes/today%20%2B%20tomorrow.md'
		);
	});

	it('builds paged memory and search paths', () => {
		expect(parityEndpoints.memories.list({ limit: 25, offset: 50 })).toBe(
			'/v1/memory?limit=25&offset=50'
		);
		expect(parityEndpoints.memories.detail('abc-123')).toBe('/v1/memory/abc-123');
		expect(parityEndpoints.memories.lineage('abc-123')).toBe('/v1/memory/abc-123/lineage');
		expect(
			parityEndpoints.memories.list({
				limit: 50,
				healthFilter: 'review-overdue'
			})
		).toBe('/v1/memory?limit=50&healthFilter=review-overdue');
	});

	it('builds the resurface and review paths, clamping the limit to 1..10', () => {
		expect(parityEndpoints.resurface()).toBe('/v1/me/resurface');
		expect(parityEndpoints.resurface(3)).toBe('/v1/me/resurface?limit=3');
		expect(parityEndpoints.resurface(10)).toBe('/v1/me/resurface?limit=10');
		expect(parityEndpoints.resurface(25)).toBe('/v1/me/resurface?limit=10');
		expect(parityEndpoints.resurface(0)).toBe('/v1/me/resurface?limit=1');
		expect(parityEndpoints.memories.review('abc 123')).toBe('/v1/memory/abc%20123/review');
	});

	it('builds the learned digest path, sending since only when given', () => {
		expect(parityEndpoints.learned()).toBe('/v1/me/learned');
		expect(parityEndpoints.learned('2026-10-13T00:00:00Z')).toBe(
			'/v1/me/learned?since=2026-10-13T00%3A00%3A00Z'
		);
		expect(parityEndpoints.learned(new Date('2026-10-13T00:00:00Z'))).toBe(
			'/v1/me/learned?since=2026-10-13T00%3A00%3A00.000Z'
		);
		expect(parityEndpoints.improvement.decideChange('chg 1', 'approve')).toBe(
			'/v1/me/improvement/changes/chg%201/approve'
		);
		expect(parityEndpoints.improvement.decideChange('chg-1', 'reject')).toBe(
			'/v1/me/improvement/changes/chg-1/reject'
		);
	});

	it('builds the brief and commitment paths', () => {
		expect(parityEndpoints.brief.get()).toBe('/v1/me/brief');
		expect(parityEndpoints.brief.get('2026-10-20')).toBe('/v1/me/brief?date=2026-10-20');
		expect(parityEndpoints.brief.feedback('b 1', 'openLoops-2')).toBe(
			'/v1/me/brief/b%201/cards/openLoops-2/feedback'
		);
		expect(parityEndpoints.commitments.list()).toBe('/v1/me/commitments?state=open');
		expect(parityEndpoints.commitments.list('all')).toBe('/v1/me/commitments?state=all');
		expect(parityEndpoints.commitments.update('c/1')).toBe('/v1/me/commitments/c%2F1');
	});

	it('builds the calendar events and meeting brief paths', () => {
		expect(parityEndpoints.calendar.events()).toBe('/v1/calendar/events');
		expect(parityEndpoints.calendar.events({ limit: 50 })).toBe('/v1/calendar/events?limit=50');
		expect(parityEndpoints.calendar.events({ limit: 500 })).toBe('/v1/calendar/events?limit=50');
		expect(parityEndpoints.calendar.events({ limit: 0 })).toBe('/v1/calendar/events?limit=1');
		expect(parityEndpoints.calendar.brief('ev 1/2')).toBe('/v1/calendar/events/ev%201%2F2/brief');
	});

	it('builds the recap and related-memory paths', () => {
		expect(parityEndpoints.recap()).toBe('/v1/me/recap?range=7d');
		expect(parityEndpoints.recap('30d')).toBe('/v1/me/recap?range=30d');
		expect(parityEndpoints.memories.related('abc 123', 5)).toBe(
			'/v1/memory/abc%20123/related?limit=5'
		);
		expect(parityEndpoints.memories.related('abc')).toBe('/v1/memory/abc/related');
	});

	it('flags a written note on upload, and only then', () => {
		expect(parityEndpoints.vault.upload('inbox/a.md', undefined, { note: true })).toBe(
			'/v1/vault/files?path=inbox%2Fa.md&note=true'
		);
		expect(
			parityEndpoints.vault.upload('inbox/a.md', undefined, { note: true, processed: true })
		).toBe('/v1/vault/files?path=inbox%2Fa.md&processed=true&note=true');
		expect(parityEndpoints.vault.upload('inbox/a.png', 'sp-1')).toBe(
			'/v1/vault/files?path=inbox%2Fa.png&space_id=sp-1'
		);
	});

	it('builds daily and work-management paths', () => {
		expect(parityEndpoints.today.outputs({ limit: 20 })).toBe('/v1/skills/outputs?limit=20');
		expect(parityEndpoints.work.tasks({ limit: 10 })).toBe('/v1/tasks?limit=10');
		expect(parityEndpoints.work.projects({ limit: 10 })).toBe('/v1/projects?limit=10');
		expect(parityEndpoints.work.reminders({ limit: 10 })).toBe('/v1/reminders?limit=10');
	});

	it('builds year and month recap paths, sending month only for a month', () => {
		expect(parityEndpoints.periodRecap({ period: 'year', year: 2026, month: 3 })).toBe(
			'/v1/me/recap/period?period=year&year=2026'
		);
		expect(parityEndpoints.periodRecap({ period: 'month', year: 2026, month: 3 })).toBe(
			'/v1/me/recap/period?period=month&year=2026&month=3'
		);
	});
});
