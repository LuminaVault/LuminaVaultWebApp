/**
 * "Your week" on Home, the recap behind it, and what a save connects to.
 *
 * The recap is two lazy chunks deep (the strip, then the dialog), so the only
 * honest test that it works at all is in a built app. The share path is
 * driven down its fallback — no file sharing, so a PNG download plus the
 * text on the clipboard — because that is what every desktop browser without
 * a share sheet gets, and it is the branch that can fail silently.
 */

import { expect, gotoApp, test } from './fixtures/app';
import { recapWeek } from './fixtures/payloads';

test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });

test.describe('your week', () => {
	test('the strip shows the week and opens the recap', async ({ page, api }) => {
		await gotoApp(page, '/home');

		const strip = page.getByRole('button', { name: /^Your week:/ });
		await expect(strip).toBeVisible();
		await expect(strip).toHaveAccessibleName(
			`Your week: ${recapWeek.totals.captures} captures, ${recapWeek.totals.learned} learned, ${recapWeek.totals.streakDays}-day streak. Open recap`
		);
		expect(api.callsTo('GET', '/v1/me/recap').map((call) => call.search)).toEqual(['?range=7d']);

		await strip.click();

		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('heading', { name: 'Last 7 days' })).toBeVisible();
		// Local calendar days, as sent — run west of Greenwich, where parsing
		// them as UTC would print Oct 8 – Oct 14.
		await expect(dialog.getByText('Oct 9 – Oct 15 · Private to you')).toBeVisible();
		await expect(dialog.getByText('+3 vs previous 7 days')).toBeVisible();
		// The dialog opened on the week the strip already had.
		expect(api.callsTo('GET', '/v1/me/recap')).toHaveLength(1);
	});

	test('switches to 30 days and spells out a chosen day', async ({ page, api }) => {
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: /^Your week:/ }).click();
		const dialog = page.getByRole('dialog');

		await dialog.getByRole('tab', { name: '30 days' }).click();

		await expect(dialog.getByRole('heading', { name: 'Last 30 days' })).toBeVisible();
		await expect(dialog.getByText('Sep 16 – Oct 15 · Private to you')).toBeVisible();
		expect(api.callsTo('GET', '/v1/me/recap').map((call) => call.search)).toContain('?range=30d');

		await expect(dialog.getByText('Tap a day to see its breakdown.')).toBeVisible();
		const busiest = dialog.getByRole('button', {
			name: 'Wed, Oct 14: 3 captures, 2 learned, 1 asked, 1 reviewed'
		});
		await busiest.click();
		await expect(busiest).toHaveAttribute('aria-pressed', 'true');
		await expect(dialog.getByText('· 3 captures · 2 learned · 1 asked · 1 reviewed')).toBeVisible();

		// Keyboard: arrow to the next day, Enter to choose it.
		await busiest.focus();
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('Enter');
		await expect(dialog.getByRole('button', { name: /^Thu, Oct 15:/ })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	});

	test('share falls back to a PNG download and copied text', async ({ page }) => {
		await page.addInitScript(() => {
			// No file sharing here, and a clipboard we can read back.
			Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
			Object.defineProperty(navigator, 'clipboard', {
				value: {
					writeText: async (text: string) => {
						(window as unknown as { __copied?: string }).__copied = text;
					}
				},
				configurable: true
			});
		});
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: /^Your week:/ }).click();

		const download = page.waitForEvent('download');
		await page.getByRole('dialog').getByRole('button', { name: 'Share recap' }).click();

		expect((await download).suggestedFilename()).toBe('luminavault-recap-7d-2026-10-15.png');
		await expect(page.getByText('Recap image saved · text copied')).toBeVisible();
		expect(await page.evaluate(() => (window as unknown as { __copied?: string }).__copied)).toBe(
			recapWeek.shareText
		);
	});
});

test.describe('what a save connects to', () => {
	test('a saved note offers its connections, and they open on Memories', async ({ page, api }) => {
		await gotoApp(page, '/home');

		await page.getByPlaceholder('What do you want to remember?').fill('Dentist moved to Thursday');
		await page.getByRole('button', { name: 'Save', exact: true }).click();

		const connects = page.getByRole('button', { name: 'Connects to 2' });
		await expect(connects).toBeVisible();
		const upload = api.calls.find(
			(call) => call.method === 'POST' && call.path === '/v1/vault/files'
		);
		expect(upload?.search).toContain('note=true');
		// A finished account (the default mock) has latched Sync & Learn, so the
		// note is marked processed, as iOS does — its memory already exists.
		expect(upload?.search).toContain('processed=true');
		expect(api.callsTo('GET', '/v1/memory/mem-1/related')[0]?.search).toBe('?limit=5');

		await connects.click();

		await expect(page).toHaveURL(/\/memories\?memory=mem-1&related=1$/);
		const related = page.getByRole('region', { name: 'Related' });
		await expect(related).toBeInViewport();
		await expect(
			related.getByRole('button', { name: /Gateway health checks belong on the Hermes dashboard/ })
		).toBeVisible();
	});
});
