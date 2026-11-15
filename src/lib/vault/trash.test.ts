import { describe, expect, it } from 'vitest';
import { daysLeft, daysLeftLabel, newestForPath, restoredMessage } from './trash';

const now = new Date('2026-11-15T12:00:00Z');
const item = (id: string, path: string, deletedAt: string) => ({
	id,
	path,
	deletedAt,
	contentType: 'text/markdown',
	sizeBytes: 1
});

describe('trash helpers', () => {
	it('counts the days left before the purge', () => {
		expect(daysLeft('2026-11-15T12:00:00Z', now)).toBe(30);
		expect(daysLeft('2026-10-20T12:00:00Z', now)).toBe(4);
		expect(daysLeft('2026-09-01T00:00:00Z', now)).toBe(0);
		expect(daysLeftLabel('2026-10-16T13:00:00Z', now)).toBe('Deleted for good within a day');
		expect(daysLeftLabel('2026-11-14T12:00:00Z', now)).toBe('Deleted for good in 29 days');
	});

	it('says when a restore picked a new name', () => {
		expect(restoredMessage({ path: 'inbox/a.md' }, 'inbox/a.md')).toBe('Restored inbox/a.md');
		expect(restoredMessage({ path: 'inbox/a.md' }, 'inbox/a-restored.md')).toBe(
			'Restored as inbox/a-restored.md'
		);
	});

	it('finds the newest trash item for a path', () => {
		const items = [
			item('1', 'inbox/a.md', '2026-11-10T00:00:00Z'),
			item('2', 'inbox/a.md', '2026-11-15T00:00:00Z'),
			item('3', 'inbox/b.md', '2026-11-15T01:00:00Z')
		];
		expect(newestForPath(items, 'inbox/a.md')?.id).toBe('2');
		expect(newestForPath(items, 'inbox/c.md')).toBeUndefined();
	});
});
