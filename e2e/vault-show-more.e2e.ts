/**
 * The vault lists its newest 100 files. After an import there are more, and
 * "Show more files" is the only way to browse to them.
 */

import { expect, gotoApp, test } from './fixtures/app';

function file(n: number) {
	return {
		id: `file-${n}`,
		path: `notes/${String(n).padStart(3, '0')}.md`,
		contentType: 'text/markdown',
		sizeBytes: 1024,
		createdAt: '2026-12-23T12:45:03Z'
	};
}

test('shows the files after the first page', async ({ page, api }) => {
	const older = '2026-12-23T12:45:03Z';
	api.override('GET /v1/vault/files', ({ url }) =>
		url.searchParams.get('before') === older
			? { files: Array.from({ length: 20 }, (_, i) => file(100 + i)), limit: 100 }
			: { files: Array.from({ length: 100 }, (_, i) => file(i)), limit: 100, nextBefore: older }
	);

	await gotoApp(page, '/vault');
	await expect(page.getByText('100+ files')).toBeVisible();
	await expect(page.getByRole('button', { name: 'notes/119.md' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Show more files' }).click();
	await expect(page.getByRole('button', { name: 'notes/119.md' })).toBeAttached();
	await expect(page.getByText('120 files', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Show more files' })).toHaveCount(0);
});
