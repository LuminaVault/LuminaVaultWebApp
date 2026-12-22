/** "Send feedback" is reachable from every page, on a computer and a phone. */

import { expect, gotoApp, test } from './fixtures/app';

test.describe('feedback', () => {
	test('opens from the sidebar with an address and Discord', async ({ page }) => {
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: 'Send feedback' }).click();

		const dialog = page.getByRole('dialog', { name: 'Send feedback' });
		await expect(dialog.getByRole('link', { name: 'Write an email' })).toHaveAttribute(
			'href',
			/^mailto:[^?]+@[^?]+\?subject=LuminaVault%20feedback$/
		);
		await expect(dialog.getByRole('link', { name: 'Open Discord' })).toHaveAttribute(
			'href',
			/^https:\/\/discord\.gg\//
		);
	});

	test('opens from the More sheet on a phone', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await gotoApp(page, '/home');
		await page.getByRole('button', { name: 'More' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Send feedback' }).click();
		await expect(page.getByRole('dialog', { name: 'Send feedback' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Write an email' })).toBeVisible();
	});
});
