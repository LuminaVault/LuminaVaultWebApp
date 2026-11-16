/**
 * Backlog E4.4: the reader's History drawer lists a note's saved versions,
 * shows what changed since one, and restores it with If-Match of the text on
 * screen. A 412 (edited elsewhere) is reported and nothing is replaced.
 */

import { withStatus, withText } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const FILE = {
	id: 'file-1',
	path: 'inbox/plan.md',
	contentType: 'text/markdown',
	sizeBytes: 40,
	createdAt: '2026-11-01T10:00:00Z'
};
const NOW_TEXT = '# Plan\n\nShip on Friday\nTell the team\n';
const OLD_TEXT = '# Plan\n\nShip on Monday\nTell the team\n';
const V1 = 'a'.repeat(40);
const V2 = 'b'.repeat(40);
const VERSIONS = {
	versions: [
		{
			sha: V2,
			committedAt: '2026-11-16T09:00:00Z',
			message: 'upload: inbox/plan.md',
			reason: 'upload',
			sizeBytes: NOW_TEXT.length,
			deleted: false
		},
		{
			sha: V1,
			committedAt: '2026-11-15T09:00:00Z',
			message: 'upload: inbox/plan.md',
			reason: 'upload',
			sizeBytes: OLD_TEXT.length,
			deleted: false
		}
	]
};

test.describe('vault history', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', { files: [FILE] });
		api.override('GET /v1/vault/files/inbox/plan.md', withText(NOW_TEXT));
		api.override('GET /v1/vault/history', VERSIONS);
		api.override(`GET /v1/vault/versions/${V1}`, withText(OLD_TEXT));
	});

	test('compares a version and restores it', async ({ page, api }) => {
		api.override(`POST /v1/vault/versions/${V1}/restore`, { ...FILE, sizeBytes: OLD_TEXT.length });

		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		await page.getByRole('button', { name: `History of ${FILE.path}` }).click();

		const drawer = page.getByTestId('note-history');
		await expect(drawer.getByRole('button', { name: /Saved/ })).toHaveCount(2);
		await drawer.getByRole('button', { name: /Saved/ }).nth(1).click();

		const changes = drawer.getByRole('list', { name: 'Changes since this version' });
		await expect(changes.getByText('Ship on Monday')).toBeVisible();
		await expect(changes.getByText('Ship on Friday')).toBeVisible();
		await expect(drawer.getByText('+1')).toBeVisible();

		await drawer.getByRole('button', { name: 'Restore this version' }).click();
		await expect(page.getByText(/Restored the version from/)).toBeVisible();

		const restore = api.calls.find(
			(c) => c.method === 'POST' && c.path === `/v1/vault/versions/${V1}/restore`
		);
		expect(restore?.search).toBe('?path=inbox%2Fplan.md');
		const history = api.calls.find((c) => c.path === '/v1/vault/history');
		expect(history?.search).toBe('?path=inbox%2Fplan.md');
	});

	test('a note edited elsewhere is not replaced', async ({ page, api }) => {
		api.override(
			`POST /v1/vault/versions/${V1}/restore`,
			withStatus(412, { error: { message: 'stale' } })
		);

		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		await page.getByRole('button', { name: `History of ${FILE.path}` }).click();
		const drawer = page.getByTestId('note-history');
		await drawer.getByRole('button', { name: /Saved/ }).nth(1).click();
		await drawer.getByRole('button', { name: 'Restore this version' }).click();
		await expect(page.getByText(/changed since you opened it/)).toBeVisible();
		await expect(drawer).toBeVisible();
	});

	test('says when there is no history yet', async ({ page, api }) => {
		api.override('GET /v1/vault/history', { versions: [] });
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		await page.getByRole('button', { name: `History of ${FILE.path}` }).click();
		await expect(
			page.getByText('No saved versions yet. History starts with the next save.')
		).toBeVisible();
	});
});
