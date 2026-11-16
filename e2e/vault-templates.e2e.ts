/**
 * Backlog E6.3: "Today's note" opens (or creates) the daily note, and "New from
 * template" seeds the starter templates the first time, then creates a note.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const note = (path: string) => ({
	id: path,
	path,
	contentType: 'text/markdown',
	sizeBytes: 10,
	createdAt: '2026-11-16T08:00:00Z'
});

test.describe('vault templates and daily notes', () => {
	test("opens today's note in the reader", async ({ page, api }) => {
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: "Today's note" }).click();
		await expect(
			page.getByRole('button', { name: 'Move daily/2026-11-16.md to Trash' })
		).toBeVisible();
		const call = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/vault/daily');
		expect(call?.search).toContain('tz=');
	});

	test('seeds templates once and creates a note from one', async ({ page, api }) => {
		let seeded = false;
		let created = false;
		api.override('GET /v1/vault/files', ({ url }) => {
			if (url.searchParams.get('space') !== 'templates') {
				// Like the server: the new note is listed once it exists.
				return { files: created ? [note('inbox/Weekly-sync.md')] : [], limit: 100 };
			}
			return {
				files: seeded ? [note('templates/meeting.md'), note('templates/daily.md')] : [],
				limit: 100
			};
		});
		api.override('POST /v1/vault/templates/seed', () => {
			seeded = true;
			return { spaceId: 'space-templates', created: ['daily.md', 'meeting.md'] };
		});
		api.override('POST /v1/vault/notes/from-template', () => {
			created = true;
			return withStatus(201, note('inbox/Weekly-sync.md'));
		});

		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: 'New from template' }).click();
		const options = page.getByTestId('template-options');
		await expect(options.getByRole('button', { name: 'Daily' })).toBeVisible();
		await options.getByRole('button', { name: 'Meeting' }).click();
		await page.getByLabel('Note title').fill('Weekly sync');
		await page.getByRole('button', { name: 'Create note' }).click();

		await expect(
			page.getByRole('button', { name: 'Move inbox/Weekly-sync.md to Trash' })
		).toBeVisible();
		const create = api.calls.find((c) => c.path === '/v1/vault/notes/from-template');
		expect(create?.body).toMatchObject({ template: 'meeting.md', title: 'Weekly sync' });
		expect(api.calls.filter((c) => c.path === '/v1/vault/templates/seed')).toHaveLength(1);
	});

	test('says so when the note name is taken', async ({ page, api }) => {
		api.override('GET /v1/vault/files', { files: [note('templates/project.md')], limit: 100 });
		api.override(
			'POST /v1/vault/notes/from-template',
			withStatus(409, { error: { message: 'a note with that name already exists' } })
		);
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: 'New from template' }).click();
		await page.getByLabel('Note title').fill('Garden');
		await page.getByRole('button', { name: 'Create note' }).click();
		await expect(page.getByRole('alert')).toContainText('already exists');
	});
});
