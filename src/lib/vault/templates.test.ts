import { describe, expect, it, vi } from 'vitest';
import {
	createFromTemplate,
	listTemplates,
	openDailyNote,
	templateLabel,
	templateName
} from './templates';

const file = (path: string) => ({ id: path, path, contentType: 'text/markdown', sizeBytes: 1 });

describe('template helpers', () => {
	it('names and labels templates', () => {
		expect(templateName('templates/meeting.md')).toBe('meeting.md');
		expect(templateLabel('templates/weekly-review.md')).toBe('Weekly review');
		expect(templateLabel('templates/daily.md')).toBe('Daily');
	});

	it('seeds the starter set when the user has no templates', async () => {
		const lists = [
			{ files: [] },
			{ files: [file('templates/project.md'), file('templates/daily.md')] }
		];
		const request = vi.fn(async (path: string) =>
			path.startsWith('/v1/vault/files') ? lists.shift() : { spaceId: 's', created: ['daily.md'] }
		);
		const out = await listTemplates({ request } as never);
		expect(out.map((f) => f.path)).toEqual(['templates/daily.md', 'templates/project.md']);
		expect(request).toHaveBeenCalledWith('/v1/vault/templates/seed', { method: 'POST' });
	});

	it('does not seed when templates exist, and skips non-markdown', async () => {
		const request = vi.fn(async () => ({
			files: [file('templates/meeting.md'), file('templates/cover.png')]
		}));
		const out = await listTemplates({ request } as never);
		expect(out.map((f) => f.path)).toEqual(['templates/meeting.md']);
		expect(request).toHaveBeenCalledTimes(1);
	});

	it('sends the time zone with the daily note and the template', async () => {
		const request = vi.fn(async () => file('daily/2026-11-16.md'));
		await openDailyNote({ request } as never, 'Europe/Lisbon');
		expect(request).toHaveBeenCalledWith('/v1/vault/daily?tz=Europe%2FLisbon', { method: 'POST' });

		await createFromTemplate({ request } as never, {
			template: 'meeting.md',
			title: 'Sync',
			spaceId: 'abc',
			tz: 'UTC'
		});
		expect(request).toHaveBeenLastCalledWith('/v1/vault/notes/from-template', {
			method: 'POST',
			bodyEncoding: 'json',
			body: { template: 'meeting.md', title: 'Sync', spaceId: 'abc', tz: 'UTC' }
		});
	});
});
