/**
 * The vault reader shows a note's wikilinks both ways — which notes link to
 * it, and which it links to — and a click opens the linked note. Before this,
 * backlinks existed only on the server (`GET /v1/vault/links/:id`).
 */

import { expect, gotoApp, test } from './fixtures/app';

const MIGRATION = {
	id: 'file-1',
	path: 'notes/migration.md',
	contentType: 'text/markdown',
	sizeBytes: 2048,
	createdAt: '2026-11-01T10:00:00Z'
};
const CUTOVER = {
	id: 'file-2',
	path: 'notes/cutover.md',
	contentType: 'text/markdown',
	sizeBytes: 1024,
	createdAt: '2026-11-02T10:00:00Z'
};

const link = { sourceLine: 3, resolutionState: 'resolved' };

test.describe('vault backlinks panel', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', { files: [MIGRATION, CUTOVER] });
		api.override('GET /v1/vault/links/:id', ({ params }) =>
			params.id === 'file-1'
				? {
						vaultFileID: 'file-1',
						path: MIGRATION.path,
						incoming: [
							{ ...link, sourcePath: CUTOVER.path, rawTarget: 'migration', targetSlug: 'migration' }
						],
						outgoing: [
							{
								...link,
								rawTarget: 'rollback plan',
								targetSlug: 'rollback-plan',
								resolutionState: 'unresolved'
							}
						]
					}
				: {
						vaultFileID: 'file-2',
						path: CUTOVER.path,
						incoming: [],
						outgoing: [
							{
								...link,
								rawTarget: 'migration',
								targetSlug: 'migration',
								targetPath: MIGRATION.path
							}
						]
					}
		);
	});

	test('lists linking notes and opens one on click', async ({ page }) => {
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /notes\/migration\.md/ }).click();

		const panel = page.getByTestId('note-links');
		const linkedFrom = panel.getByRole('region', { name: 'Linked from' });
		await expect(linkedFrom.getByRole('button', { name: CUTOVER.path })).toBeVisible();
		await expect(panel.getByText('[[rollback plan]]')).toBeVisible();

		await linkedFrom.getByRole('button', { name: CUTOVER.path }).click();

		// The reader now shows the cutover note, whose panel links back.
		await expect(page.getByText(CUTOVER.path, { exact: true }).first()).toBeVisible();
		await expect(
			panel.getByRole('region', { name: 'Links to' }).getByRole('button', { name: MIGRATION.path })
		).toBeVisible();
	});
});
