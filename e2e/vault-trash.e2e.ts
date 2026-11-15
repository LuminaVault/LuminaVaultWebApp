/**
 * Backlog E3.3: a delete moves a file to the Trash, which lists it for 30 days
 * with Restore and Delete forever. The reader's "Move to Trash" is the web's
 * only delete, and its toast offers Undo.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const DELETED_AT = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

const PLAN = {
	id: 'trash-1',
	path: 'inbox/plan.md',
	title: 'Launch plan',
	contentType: 'text/markdown',
	sizeBytes: 2048,
	deletedAt: DELETED_AT
};
const DRAFT = {
	id: 'trash-2',
	path: 'inbox/draft.md',
	contentType: 'text/markdown',
	sizeBytes: 512,
	deletedAt: DELETED_AT
};

test.describe('vault trash', () => {
	test('restores a file and deletes another for good', async ({ page, api }) => {
		api.override('GET /v1/vault/trash', { items: [PLAN, DRAFT] });
		api.override('POST /v1/vault/trash/trash-1/restore', {
			id: 'file-9',
			path: 'inbox/plan-restored.md',
			contentType: 'text/markdown',
			sizeBytes: 2048,
			createdAt: '2026-11-15T10:00:00Z'
		});

		await gotoApp(page, '/vault/trash');
		const list = page.getByTestId('trash-list');
		const plan = list.getByRole('listitem', { name: PLAN.path });
		await expect(plan.getByText('Launch plan')).toBeVisible();
		await expect(plan.getByText(/Deleted for good in 28 days/)).toBeVisible();

		await plan.getByRole('button', { name: 'Restore' }).click();
		await expect(page.getByText('Restored as inbox/plan-restored.md')).toBeVisible();
		await expect(plan).toHaveCount(0);
		expect(
			api.calls.some((c) => c.method === 'POST' && c.path === '/v1/vault/trash/trash-1/restore')
		).toBe(true);

		const draft = list.getByRole('listitem', { name: DRAFT.path });
		await draft.getByRole('button', { name: 'Delete forever' }).click();
		expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false);
		await draft.getByRole('button', { name: 'Confirm delete' }).click();
		await expect(page.getByText('Trash is empty')).toBeVisible();
		expect(
			api.calls.some((c) => c.method === 'DELETE' && c.path === '/v1/vault/trash/trash-2')
		).toBe(true);
	});

	test('a file gone from disk drops out with a message', async ({ page, api }) => {
		api.override('GET /v1/vault/trash', { items: [DRAFT] });
		api.override(
			'POST /v1/vault/trash/trash-2/restore',
			withStatus(410, { error: { message: 'the deleted file is no longer available' } })
		);

		await gotoApp(page, '/vault/trash');
		await page.getByRole('button', { name: 'Restore' }).click();
		await expect(page.getByText('This file is no longer available.')).toBeVisible();
		await expect(page.getByText('Trash is empty')).toBeVisible();
	});

	test('the reader moves a file to the Trash', async ({ page, api }) => {
		const file = {
			id: 'file-1',
			path: 'notes/migration.md',
			contentType: 'text/markdown',
			sizeBytes: 2048,
			createdAt: '2026-11-01T10:00:00Z'
		};
		api.override('GET /v1/vault/files', { files: [file] });

		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /notes\/migration\.md/ }).click();
		await page.getByRole('button', { name: `Move ${file.path} to Trash` }).click();

		await expect(page.getByText(`Moved ${file.path} to Trash`)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
		expect(
			api.calls.some(
				(c) => c.method === 'DELETE' && c.path === '/v1/vault/files/notes/migration.md'
			)
		).toBe(true);
	});
});
