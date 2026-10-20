/**
 * The Community board, against the mocked API: the Daily Post is pinned with
 * the server's AI label, threads list, a member without a profile is sent to
 * profile setup, and a switched-off board leaves the nav and says so.
 */

import { expect, gotoApp, test } from './fixtures/app';
import { communityDaily, communityMe } from './fixtures/payloads';

test.describe('community', () => {
	test('pins the Daily Post with its AI label above the threads', async ({ page }) => {
		await gotoApp(page, '/community');

		const daily = page.getByRole('region', { name: 'Daily Post' });
		await expect(daily.getByText(communityDaily.aiLabel)).toBeVisible();
		await expect(daily.getByText('LuminaVault', { exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Tagging voice notes by project' })).toBeVisible();
	});

	test('posting without a profile opens setup with the Guidelines checkbox', async ({ page }) => {
		await gotoApp(page, '/community');

		await page.getByRole('button', { name: 'Set up profile' }).click();
		const dialog = page.getByRole('dialog', { name: 'Join the Community' });
		await expect(dialog).toBeVisible();
		const save = dialog.getByRole('button', { name: 'Continue' });
		await dialog.getByLabel('Handle').fill('ada_l');
		await dialog.getByLabel('Display name').fill('Ada');
		await expect(save).toBeDisabled();
		await dialog.getByRole('checkbox').check();
		await expect(save).toBeEnabled();
		await expect(dialog.getByRole('link', { name: 'Community Guidelines' })).toHaveAttribute(
			'href',
			/\/terms#community$/
		);
	});

	test('a switched-off board is out of the nav and explains itself', async ({ page, api }) => {
		api.override('GET /v1/community/me', { ...communityMe, enabled: false });
		await gotoApp(page, '/community');

		await expect(page.getByText('Community is not available')).toBeVisible();
		await expect(page.locator('nav[aria-label="Sections"] a[href="/community"]')).toHaveCount(0);

		// The palette reads the same switch: no dead "Community" row either.
		await page.keyboard.press('ControlOrMeta+k');
		const search = page.getByRole('textbox', { name: 'Search commands' });
		await expect(search).toBeFocused();
		await search.fill('community');
		await expect(page.getByRole('dialog').getByRole('button', { name: /Community/ })).toHaveCount(
			0
		);
	});

	test('a switched-on board is in the command palette', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.keyboard.press('ControlOrMeta+k');
		await page.getByRole('textbox', { name: 'Search commands' }).fill('community');
		await expect(page.getByRole('dialog').getByRole('button', { name: /Community/ })).toBeVisible();
	});
});
