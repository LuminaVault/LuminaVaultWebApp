/**
 * The Cerberus router page: the profiles load without the month's numbers,
 * and controls that cannot work in production are not offered.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';
import { routerProfiles } from './fixtures/payloads';

const policies = { name: 'Routing policy' };

test('shows the profiles and the numbers of the month', async ({ page }) => {
	await gotoApp(page, '/router');

	await expect(page.getByRole('radiogroup', policies)).toBeVisible();
	await expect(page.getByText('Requests this month')).toBeVisible();
	// A managed profile has one route, so rules would change nothing.
	await expect(page.getByRole('heading', { name: 'Visual rule flow' })).toHaveCount(0);
});

test('a failed dashboard hides its tiles and nothing else', async ({ page, api }) => {
	api.override('GET /v1/router/dashboard', withStatus(500, {}));
	await gotoApp(page, '/router');

	await expect(page.getByRole('radiogroup', policies)).toBeVisible();
	await expect(page.getByText('Requests this month')).toHaveCount(0);
	await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
});

test('own-key profiles get rules, without parallel ensembles', async ({ page, api }) => {
	api.override('GET /v1/router', {
		...routerProfiles,
		profiles: [{ ...routerProfiles.profiles[0], mode: 'byok' }]
	});
	await gotoApp(page, '/router');

	await expect(page.getByRole('heading', { name: 'Visual rule flow' })).toBeVisible();
	await expect(page.locator('option[value="sequential"]')).toHaveCount(1);
	await expect(page.locator('option[value="ensemble"]')).toHaveCount(0);
});

test('the playground sends visitors to the router while it is off', async ({ page }) => {
	await gotoApp(page, '/router/playground');

	await expect(page).toHaveURL(/\/router$/);
	await expect(page.getByRole('navigation', { name: 'Router sections' })).toHaveCount(0);
});
