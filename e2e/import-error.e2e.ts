/**
 * When the server refuses an import, the Import page says why.
 *
 * The API client throws a plain object, not an `Error`, so a page that only
 * checks `instanceof Error` hides the server's reason behind its fallback.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const PDF = {
	name: 'report.pdf',
	mimeType: 'application/pdf',
	buffer: Buffer.from('%PDF-1.4\n')
};

test('a refused import shows the reason from the server', async ({ page, api }) => {
	const reason = 'storage quota exceeded: 1.0 GiB of 1.0 GiB used';
	api.override('POST /v1/ingestions', withStatus(413, { error: { message: reason } }));
	await gotoApp(page, '/import');

	await page.locator('input[type="file"]').setInputFiles(PDF);
	await page.getByRole('button', { name: 'Import 1 item' }).click();

	await expect(page.getByText(reason)).toBeVisible();
	await expect(page.getByText('Could not start ingestion.')).toHaveCount(0);
	// The file stays in the list, so it can be tried again.
	await expect(page.getByRole('button', { name: 'Import 1 item' })).toBeEnabled();
});
