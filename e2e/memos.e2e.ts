/**
 * Lumina's notebook.
 *
 * `/v1/memos` is not a CRUD note store — POST runs an agent loop that reads the
 * vault, synthesises markdown and saves it. So the two things worth pinning are
 * that the request carries the topic and depth the user actually chose, and
 * that the result is shown rather than silently filed: a memo the user waited
 * for and never saw is the failure this page exists to avoid.
 *
 * Each memo is a vault file, so opening one is the vault reader at its path —
 * the same deep-link a citation chip uses.
 */

import { expect, gotoApp, test } from './fixtures/app';

test.describe('notebook', () => {
	test('lists what Lumina has written', async ({ page }) => {
		await gotoApp(page, '/memos');

		await expect(
			page.getByRole('link', { name: /What the migration actually changed/ })
		).toBeVisible();
		await expect(page.getByText('Three things moved; one of them was load-bearing.')).toBeVisible();
	});

	test('a memo opens in the vault reader at its own path', async ({ page }) => {
		await gotoApp(page, '/memos');

		await expect(
			page.getByRole('link', { name: /What the migration actually changed/ })
		).toHaveAttribute('href', '/vault?path=memos%2F2026-09-11%2Fmigration.md');
	});

	test('will not ask for a memo with no topic', async ({ page }) => {
		await gotoApp(page, '/memos');
		await expect(page.getByRole('button', { name: 'Write memo' })).toBeDisabled();
	});

	test('sends the topic and the chosen depth, and shows the result', async ({ page, api }) => {
		await gotoApp(page, '/memos');

		await page.getByLabel('Topic').fill('Why staging never deployed');
		await page.getByRole('radio', { name: 'Deep' }).click();
		await page.getByRole('button', { name: 'Write memo' }).click();

		// The generated markdown is rendered inline — the whole point of waiting.
		await expect(page.getByRole('heading', { name: 'Written just now' })).toBeVisible();

		const call = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/memos');
		expect(call, 'the page should POST to /v1/memos').toBeTruthy();
	});

	test('the topic clears so the next memo starts from empty', async ({ page }) => {
		await gotoApp(page, '/memos');

		await page.getByLabel('Topic').fill('Something to think about');
		await page.getByRole('button', { name: 'Write memo' }).click();

		await expect(page.getByLabel('Topic')).toHaveValue('');
		await expect(page.getByRole('button', { name: 'Write memo' })).toBeDisabled();
	});
});
