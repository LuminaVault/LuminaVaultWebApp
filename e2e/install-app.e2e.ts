/**
 * Installing the web app on a computer, from Settings.
 *
 * Playwright's Chromium never offers a real install prompt, so the event is
 * sent by hand; the dialog itself is the browser's and is checked by a person.
 */

import type { Page } from '@playwright/test';
import { expect, gotoApp, shellTitle, test } from './fixtures/app';

const rail = (page: Page) => page.locator('nav[aria-label="Settings"]');

test.describe('Install on your computer', () => {
	test('points at the browser menu, then offers the button when the browser is ready', async ({
		page
	}) => {
		await gotoApp(page, '/settings');
		await rail(page).getByRole('link', { name: 'Install on your computer' }).click();
		await expect(shellTitle(page)).toHaveText('Install on your computer');
		await expect(page.getByRole('heading', { name: 'Install from your browser' })).toBeVisible();

		await page.evaluate(() => {
			const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
				prompt: async () => {
					document.documentElement.dataset.prompted = 'yes';
					window.dispatchEvent(new Event('appinstalled'));
				},
				userChoice: Promise.resolve({ outcome: 'accepted' })
			});
			window.dispatchEvent(event);
		});
		await page.getByRole('button', { name: 'Install LuminaVault' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-prompted', 'yes');
		await expect(page.getByText('Open LuminaVault from your Dock')).toBeVisible();
	});

	test('a prompt offered on another page is still there in Settings', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.evaluate(() =>
			window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }))
		);
		await page.getByRole('link', { name: 'Settings', exact: true }).first().click();
		await rail(page).getByRole('link', { name: 'Install on your computer' }).click();
		await expect(page.getByRole('button', { name: 'Install LuminaVault' })).toBeVisible();
	});

	test('is gone inside the installed app', async ({ page }) => {
		await page.addInitScript(() => {
			const real = window.matchMedia.bind(window);
			window.matchMedia = (query: string) =>
				query.includes('display-mode: standalone')
					? Object.assign(new EventTarget(), {
							matches: true,
							media: query,
							onchange: null,
							addListener: () => {},
							removeListener: () => {}
						})
					: real(query);
		});
		await gotoApp(page, '/settings');
		await expect(rail(page).getByRole('link', { name: 'Setup with Lumina' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Install on your computer' })).toHaveCount(0);
	});
});
