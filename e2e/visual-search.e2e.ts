/**
 * Searching memories with a picture.
 *
 * The thing worth pinning is that the image goes to the server as the request
 * body, with its own media type on the header — the endpoint reads that header
 * to decide how to handle the bytes, so a mismatch there fails at the server
 * rather than in any assertion about the UI.
 *
 * Files are set through the real input element, so the client-side guards run
 * exactly as they would for a person choosing a file.
 */

import { expect, gotoApp, test } from './fixtures/app';

const PNG = {
	name: 'whiteboard.png',
	mimeType: 'image/png',
	// Smallest valid PNG; the mock does not care about pixels, only the header.
	buffer: Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
		'base64'
	)
};

test.describe('visual search', () => {
	test('an image search returns the nearest memories', async ({ page, api }) => {
		await gotoApp(page, '/visual-search');

		await page.getByLabel('Image to search with').setInputFiles(PNG);

		await expect(page.getByText('The migration write-up is the through-line')).toBeVisible();

		const call = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/vision/search');
		expect(call, 'the page should POST the image to /v1/vision/search').toBeTruthy();
	});

	test('distance is shown, because an image search has nothing to sanity-check against', async ({
		page
	}) => {
		await gotoApp(page, '/visual-search');
		await page.getByLabel('Image to search with').setInputFiles(PNG);

		await expect(page.getByText(/distance 0\.184/)).toBeVisible();
	});

	test('a file the server would refuse never leaves the browser', async ({ page, api }) => {
		await gotoApp(page, '/visual-search');

		await page.getByLabel('Image to search with').setInputFiles({
			name: 'notes.pdf',
			mimeType: 'application/pdf',
			buffer: Buffer.from('%PDF-1.4')
		});

		// Named, not just refused — a wrong type and an oversized file have
		// different fixes.
		await expect(page.getByText(/application\/pdf/)).toBeVisible();
		expect(
			api.calls.some((c) => c.path === '/v1/vision/search'),
			'an unsupported type should never be uploaded'
		).toBe(false);
	});

	test('the page says plainly that it does not read text from the picture', async ({ page }) => {
		await gotoApp(page, '/visual-search');

		// This is the surprising part of the feature and the reason results can
		// look odd; hiding it would make a working search look broken.
		await expect(page.getByText(/no text is read out of it/)).toBeVisible();
	});
});
