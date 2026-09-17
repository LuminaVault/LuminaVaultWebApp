/**
 * Home is a capture surface, not a dashboard.
 *
 * The behavioural claim this file defends is the whole point of the change:
 * the first thing on the first screen is somewhere to put something. A
 * regression here would not throw — the page would just quietly go back to
 * being a report — so it is asserted on the rendered page rather than on the
 * route table.
 *
 * The two save paths are asserted by the call they make, because a note and a
 * link go to deliberately different endpoints and swapping them is silent: a
 * link saved as a note is a file containing a URL that nobody ever fetches.
 *
 * Complements `capture.e2e.ts`, which covers the global capture sheet. Both
 * must keep working; the composer is an additional entry point, not a
 * replacement.
 */

import { expect, gotoApp, test } from './fixtures/app';

test.describe('capture-first home', () => {
	test('opens on the composer, not on a dashboard tile', async ({ page }) => {
		await gotoApp(page, '/home');

		const composer = page.getByPlaceholder('What do you want to remember?');
		await expect(composer).toBeVisible();

		// A glance, not a dashboard: `payloads.homeSummary.memoriesToday`. Pinned
		// to the tile text itself — `toContainText` over the whole section would
		// also pass on a "16" or "60" elsewhere in it.
		await expect(page.getByLabel('At a glance').getByText('6', { exact: true })).toBeVisible();

		// The KPI page moved to /dashboard. If a chart is back on home, the
		// point of the screen has been lost even though nothing errored.
		await expect(page.getByRole('button', { name: 'Refresh' })).toBeHidden();
	});

	test('a typed thought is written to the vault as a note', async ({ page, api }) => {
		await gotoApp(page, '/home');

		await page.getByPlaceholder('What do you want to remember?').fill('Dentist moved to Thursday');
		await page.getByRole('button', { name: 'Save', exact: true }).click();

		await expect
			.poll(() =>
				api.calls.some((call) => call.method === 'POST' && call.path === '/v1/vault/files')
			)
			.toBe(true);

		expect(
			api.calls.some((call) => call.path === '/v1/capture/safari'),
			'a thought is not a link'
		).toBe(false);
	});

	test('a pasted link is captured as a link, not written as a note', async ({ page, api }) => {
		await gotoApp(page, '/home');

		await page.getByPlaceholder('What do you want to remember?').fill('https://example.com/post');

		// The chip is the composer saying what it understood, before you commit.
		await expect(page.getByText('Saved as a link')).toBeVisible();

		await page.getByRole('button', { name: 'Save', exact: true }).click();

		await expect
			.poll(() =>
				api.calls.some((call) => call.method === 'POST' && call.path === '/v1/capture/safari')
			)
			.toBe(true);

		expect(
			api.calls.some((call) => call.method === 'POST' && call.path === '/v1/vault/files'),
			'a link must not also be uploaded as a note'
		).toBe(false);
	});

	test('a sentence containing a link stays a note', async ({ page, api }) => {
		// Saving this as a bare bookmark would throw away the sentence, which is
		// the part the user actually wrote.
		await gotoApp(page, '/home');

		await page
			.getByPlaceholder('What do you want to remember?')
			.fill('worth reading https://example.com/post before Friday');
		await expect(page.getByText('Saved as a link')).toBeHidden();

		await page.getByRole('button', { name: 'Save', exact: true }).click();

		await expect
			.poll(() =>
				api.calls.some((call) => call.method === 'POST' && call.path === '/v1/vault/files')
			)
			.toBe(true);
		expect(api.calls.some((call) => call.path === '/v1/capture/safari')).toBe(false);
	});

	test('the feed lists what is already in the vault', async ({ page }) => {
		await gotoApp(page, '/home');

		await expect(page.getByRole('heading', { name: 'Recently saved' })).toBeVisible();
		// From `payloads.vaultFiles`.
		await expect(page.getByRole('link', { name: /migration/ })).toBeVisible();
	});

	test('the global capture button still works on home', async ({ page }) => {
		// The composer is an addition. If it swallowed the shell's capture
		// control, capture would be worse everywhere else in the app.
		await gotoApp(page, '/home');

		await page.getByRole('button', { name: 'Capture', exact: true }).click();

		await expect(page.getByRole('dialog')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Quick capture' })).toBeVisible();
	});

	test('the dashboard is still reachable, one click away', async ({ page }) => {
		await gotoApp(page, '/home');

		await page.getByRole('link', { name: 'Dashboard' }).first().click();

		await expect(page).toHaveURL(/\/dashboard$/);
		await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();
	});
});
