/**
 * The Cerberus router page: the profiles load without the month's numbers,
 * and controls that cannot work in production are not offered.
 */

import { type ApiMock, withStatus } from './fixtures/api-mock';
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

function ownKeyOnAuto(api: ApiMock) {
	api.override('GET /v1/router', {
		...routerProfiles,
		profiles: [{ ...routerProfiles.profiles[0], mode: 'byok', routingPolicy: 'autoSmart' }]
	});
}

test('an own-key profile on Auto without an OpenRouter key shows Balanced', async ({
	page,
	api
}) => {
	ownKeyOnAuto(api);
	api.override('GET /v1/me/providers', {
		providers: [{ provider: 'anthropic', kind: 'apiKey', hasCredential: true }]
	});
	await gotoApp(page, '/router');

	const group = page.getByRole('radiogroup', policies);
	await expect(group.getByRole('radio', { name: /Auto \(Smart\)/ })).toHaveCount(0);
	await expect(group.getByRole('radio', { name: /^Balanced/ })).toHaveAttribute(
		'aria-checked',
		'true'
	);
});

test('an own-key profile keeps Auto with an OpenRouter key stored', async ({ page, api }) => {
	ownKeyOnAuto(api);
	api.override('GET /v1/me/providers', {
		providers: [
			{ provider: 'anthropic', kind: 'apiKey', hasCredential: true },
			{ provider: 'openRouter', kind: 'apiKey', hasCredential: true }
		]
	});
	await gotoApp(page, '/router');

	const group = page.getByRole('radiogroup', policies);
	await expect(group.getByRole('radio', { name: /Auto \(Smart\)/ })).toHaveAttribute(
		'aria-checked',
		'true'
	);
});

test('an existing ensemble rule says why it cannot be saved', async ({ page, api }) => {
	const [profile] = routerProfiles.profiles;
	const [rule] = profile.rules;
	api.override('GET /v1/router', {
		...routerProfiles,
		profiles: [
			{
				...profile,
				mode: 'byok',
				rules: [
					{
						...rule,
						action: {
							kind: 'ensemble',
							routes: [
								{ provider: 'anthropic', model: 'claude-opus-5' },
								{ provider: 'anthropic', model: 'claude-opus-5' }
							],
							parallelStrategy: 'consensus',
							minimumSuccessfulResults: 2
						}
					}
				]
			}
		]
	});
	await gotoApp(page, '/router');

	const ruleCard = page.getByRole('group', { name: 'Coding goes to Opus' });
	await expect(ruleCard.getByRole('note')).toContainText('Switch this rule to Fallback chain');
	await expect(page.getByText('Strategy', { exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: '+ Add worker' })).toHaveCount(0);
});
