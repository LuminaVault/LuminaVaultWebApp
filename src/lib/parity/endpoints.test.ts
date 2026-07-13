import { describe, expect, it } from 'vitest';
import { parityEndpoints } from './endpoints';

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
		).toBe('/v1/vault/files?space=work+notes&q=meeting+notes&limit=50');
		expect(parityEndpoints.vault.file('notes/today + tomorrow.md')).toBe(
			'/v1/vault/files/notes%2Ftoday%20%2B%20tomorrow.md'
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

	it('builds daily and work-management paths', () => {
		expect(parityEndpoints.today.outputs({ limit: 20 })).toBe('/v1/skills/outputs?limit=20');
		expect(parityEndpoints.work.tasks({ limit: 10 })).toBe('/v1/tasks?limit=10');
		expect(parityEndpoints.work.projects({ limit: 10 })).toBe('/v1/projects?limit=10');
		expect(parityEndpoints.work.reminders({ limit: 10 })).toBe('/v1/reminders?limit=10');
	});
});
