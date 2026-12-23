/**
 * Coming back from Google to Settings → Account. The result is in the address,
 * so it must be gone from the history entry too: Back and refresh re-read it.
 */

import type { Page } from '@playwright/test';
import type { ApiMock } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const PATH = '/v1/me/backup/drive';
const connected = { enabled: false, intervalDays: 7, connected: true, needsReauth: false };

const count = (api: ApiMock, method: string, path: string) =>
	api.calls.filter((call) => call.method === method && call.path === path).length;

/** To the plan page through the app, then Back once its own content is up. */
async function leaveAndComeBack(page: Page) {
	await page.getByRole('link', { name: 'See your plan' }).click();
	await expect(page).toHaveURL(/\/settings\/billing$/);
	await expect(page.getByRole('heading', { name: 'Your plan', exact: true })).toBeVisible();
	await page.goBack();
	await expect(page).toHaveURL(/\/settings\/account$/);
}

test.describe('a successful Google Drive connect', () => {
	test.beforeEach(async ({ api, page }) => {
		let enabled = false;
		api.override(`GET ${PATH}`, () => ({ ...connected, enabled }));
		api.override(`PUT ${PATH}`, () => {
			enabled = true;
			return { ...connected, enabled };
		});
		api.override(`POST ${PATH}/run`, { queued: true });

		await gotoApp(page, '/settings/account?google=drive&status=ok');
		await expect(
			page.getByText('Google Drive connected. Your first backup is on its way.')
		).toBeVisible();
		// Local to the page as it stands, so it also shows nothing remounted.
		await expect(page.getByText(/^A backup is on its way/)).toBeVisible();
		await expect(page).toHaveURL(/\/settings\/account$/);
		expect(count(api, 'GET', PATH)).toBe(1);
		expect(count(api, 'PUT', PATH)).toBe(1);
		expect(count(api, 'POST', `${PATH}/run`)).toBe(1);
	});

	test('starts one backup, also after leaving and pressing Back', async ({ api, page }) => {
		await leaveAndComeBack(page);
		await expect(page.getByRole('button', { name: 'Back up now' })).toBeEnabled();
		expect(count(api, 'GET', PATH)).toBe(2);
		expect(count(api, 'POST', `${PATH}/run`)).toBe(1);
	});

	test('starts one backup, also after a refresh', async ({ api, page }) => {
		await page.reload();
		await expect(page.getByRole('button', { name: 'Back up now' })).toBeEnabled();
		expect(count(api, 'GET', PATH)).toBe(2);
		expect(count(api, 'POST', `${PATH}/run`)).toBe(1);
	});
});

test('the card shows a finished backup without a reload', async ({ api, page }) => {
	let ran = false;
	api.override(`GET ${PATH}`, () => {
		const status = { ...connected, enabled: true };
		if (!ran) return status;
		const now = new Date().toISOString();
		return { ...status, lastRunAt: now, lastOkAt: now, lastStatus: 'ok', lastBytes: 3782 };
	});
	api.override(`POST ${PATH}/run`, { queued: true });

	await gotoApp(page, '/settings/account');
	await page.getByRole('button', { name: 'Back up now' }).click();
	await expect(page.getByText(/^A backup is on its way/)).toBeVisible();
	ran = true;
	await expect(page.getByText(/^Last backup/)).toBeVisible({ timeout: 10_000 });
	await expect(page.getByText(/^A backup is on its way/)).toHaveCount(0);
});

test('a declined connect is explained once, not again after Back', async ({ page }) => {
	await gotoApp(page, '/settings/account?google=drive&status=error&reason=access_denied');
	const alert = page.getByText('You declined access in Google, so Google Drive was not connected.');
	await expect(alert).toBeVisible();

	await leaveAndComeBack(page);
	await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeEnabled();
	await expect(alert).toHaveCount(0);
});
