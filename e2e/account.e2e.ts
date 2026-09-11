/**
 * The account surfaces a stranger needs and Apple requires: what plan they
 * are on, a full export, and a way to delete everything.
 */

import { gotoApp, expect, test } from './fixtures/app';

test.describe('billing', () => {
	test('shows the tier and says purchases happen on iOS', async ({ page }) => {
		await gotoApp(page, '/settings/billing');
		await expect(page.getByText('Your plan')).toBeVisible();
		await expect(page.getByText('Changing your plan')).toBeVisible();
	});
});

test.describe('account deletion', () => {
	test('the delete button stays disabled until the phrase matches', async ({ page }) => {
		await gotoApp(page, '/settings/account');
		const button = page.getByRole('button', { name: 'Delete my account' });
		await expect(button).toBeDisabled();

		await page.getByLabel('Deletion confirmation').fill('delete');
		await expect(button).toBeDisabled();

		await page.getByLabel('Deletion confirmation').fill('DELETE MY ACCOUNT');
		await expect(button).toBeEnabled();
	});
});
