/**
 * Capture is reachable from anywhere, and it goes to the right place.
 *
 * The point of a global capture control is not having to navigate somewhere
 * first — so the test that matters is that it opens from an arbitrary screen,
 * not just from one that happens to host it.
 *
 * A note and a link take deliberately different routes into the backend: a
 * note is a raw upload to `/v1/vault/files` (the endpoint iOS's Capture tab
 * uses, with `space_id` filing it in one call), while a link goes to
 * `/v1/capture/safari`, which files it immediately and fetches the page
 * afterwards. Asserting the calls, not just the toast, is what stops those two
 * being quietly swapped.
 */

import { expect, gotoApp, test } from './fixtures/app';

test.describe('quick capture', () => {
	test('opens from a page that has nothing to do with capture', async ({ page }) => {
		await gotoApp(page, '/analytics');

		await page.getByRole('button', { name: 'Capture', exact: true }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Quick capture' })).toBeVisible();
	});

	test('a note is written to the vault as markdown', async ({ page, api }) => {
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: 'Capture', exact: true }).click();

		await page.getByLabel('Note').fill('Remember the Traefik router');
		await page.getByRole('button', { name: 'Capture', exact: true }).last().click();

		await expect(page.getByRole('dialog')).toBeHidden();

		const upload = api.calls.find(
			(call) => call.method === 'POST' && call.path === '/v1/vault/files'
		);
		expect(upload, 'a note should be a raw vault upload').toBeTruthy();
	});

	test('a link is captured as a link, not written as a note', async ({ page, api }) => {
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: 'Capture', exact: true }).click();

		await page.getByRole('tab', { name: 'Link' }).click();
		await page.getByLabel('Link').fill('https://example.com/article');
		await page.getByRole('button', { name: 'Capture', exact: true }).last().click();

		await expect(page.getByRole('dialog')).toBeHidden();

		expect(
			api.calls.some((call) => call.method === 'POST' && call.path === '/v1/capture/safari'),
			'a link should go to the capture pipeline, same as the composer and iOS'
		).toBe(true);
		expect(
			api.calls.some((call) => call.path === '/v1/ingestions'),
			'the sheet no longer uses the ingestion batch pipeline for a single link'
		).toBe(false);
		expect(
			api.calls.some((call) => call.method === 'POST' && call.path === '/v1/vault/files'),
			'a link must not be written as a note'
		).toBe(false);
	});

	test('will not send something that is not a link', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: 'Capture', exact: true }).click();
		await page.getByRole('tab', { name: 'Link' }).click();

		await page.getByLabel('Link').fill('remember to call back');

		// Disabled rather than failing at the server: the guard also keeps
		// non-fetchable schemes from ever being sent.
		await expect(page.getByRole('button', { name: 'Capture', exact: true }).last()).toBeDisabled();
	});

	test('an empty note cannot be submitted', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: 'Capture', exact: true }).click();

		await expect(page.getByRole('button', { name: 'Capture', exact: true }).last()).toBeDisabled();
	});

	test('files hand off to the page that already does uploads', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: 'Capture', exact: true }).click();

		const handoff = page.getByRole('link', { name: /Files and photos/ });
		await expect(handoff).toHaveAttribute('href', '/import');
	});
});
