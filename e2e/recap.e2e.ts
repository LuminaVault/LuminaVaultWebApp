/**
 * Recap — the year / month in review, played as a story.
 *
 * Pins the contract with `GET /v1/me/recap/period` (which period is asked
 * for), the player's keyboard and close paths, the unavailable state, and
 * that the share image falls back to a download where the browser cannot
 * share files.
 */

import { expect, gotoApp, test } from './fixtures/app';
import * as p from './fixtures/payloads';

test.describe('recap', () => {
	test('asks for the chosen month and plays it card by card', async ({ page, api }) => {
		await gotoApp(page, '/recap?period=month&year=2026&month=3');

		const cover = page.getByTestId('recap-cover');
		await expect(cover.getByRole('heading', { name: 'March 2026' })).toBeVisible();
		const asked = api.calls.find((c) => c.path === '/v1/me/recap/period');
		expect(asked?.search).toContain('period=month');
		expect(asked?.search).toContain('month=3');

		await page.getByRole('button', { name: 'Play your recap' }).click();
		const story = page.getByTestId('recap-story');
		await expect(story).toBeVisible();
		await expect(story.getByText('1 / 11')).toBeVisible();

		await page.keyboard.press('ArrowRight');
		await expect(story.getByText('2 / 11')).toBeVisible();
		await expect(story.getByText('memories', { exact: true })).toBeVisible();

		await page.keyboard.press('ArrowLeft');
		await expect(story.getByText('1 / 11')).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(story).toBeHidden();
	});

	test('the summary shares numbers only, as a download when files cannot be shared', async ({
		page
	}) => {
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
		});
		await gotoApp(page, '/recap?period=month&year=2026&month=3');
		await page.getByRole('button', { name: 'Play your recap' }).click();
		const story = page.getByTestId('recap-story');
		for (let i = 0; i < 10; i += 1) await page.keyboard.press('ArrowRight');
		await expect(story.getByText('11 / 11')).toBeVisible();

		const download = page.waitForEvent('download');
		await story.getByRole('button', { name: 'Share image' }).click();
		expect((await download).suggestedFilename()).toBe('luminavault-recap-2026-03.png');

		const summary = story.locator('dl');
		await expect(summary).toContainText('52');
		for (const secret of ['zebrafish', 'side_project', 'Quokka Lab', 'daily-brief']) {
			await expect(summary).not.toContainText(secret);
		}
	});

	test('a recap with too little in it says why and offers the period before', async ({
		page,
		api
	}) => {
		api.override('GET /v1/me/recap/period', {
			...p.periodRecap,
			available: false,
			unavailableReason: 'notEnoughActivity',
			order: []
		});
		await gotoApp(page, '/recap?period=month&year=2026&month=3');

		const panel = page.getByTestId('recap-unavailable');
		await expect(panel).toContainText('Not enough happened this month');
		await expect(panel.getByRole('button', { name: 'See February 2026' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Play your recap' })).toHaveCount(0);
	});
});
