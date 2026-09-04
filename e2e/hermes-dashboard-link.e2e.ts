/**
 * Linking a BYO Hermes dashboard: the credential form under Settings › Hermes,
 * which is the front door to everything the mirror card offers.
 *
 * Three things are worth locking down here and nowhere else:
 *  - the happy path enters a URL + token, PUTs them, and shows the probe result
 *    the server sent back;
 *  - the token is write-only — it never appears in the DOM after a save, and
 *    the field does not keep it;
 *  - the one failure a real user hits (`hermes_dashboard_auth_mode_unsupported`,
 *    a dashboard bound anywhere but loopback) explains the fix rather than
 *    printing the code.
 *
 * `PUT /v1/me/hermes/cron/config` is answered from `fixtures/api-mock.ts`.
 */

import type { Page } from '@playwright/test';
import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const TOKEN = 'dash-token-do-not-echo';

/** The `SettingsSection` headed "Hermes dashboard". */
function linkCard(page: Page) {
	return page
		.locator('main section')
		.filter({ has: page.getByRole('heading', { name: 'Hermes dashboard', exact: true }) });
}

/** The 502 envelope the cron bridge sends for a failed probe. */
function probeFailure(code: string) {
	return withStatus(502, { error: { message: code } });
}

async function fillCredentials(page: Page, url: string, token = TOKEN) {
	const card = linkCard(page);
	await card.getByLabel('Dashboard URL').fill(url);
	await card.getByLabel('Dashboard token').fill(token);
	return card;
}

test.describe('linking a Hermes dashboard', () => {
	test('the form sits above the mirror card and asks for both halves', async ({ page }) => {
		await gotoApp(page, '/settings/hermes');
		const card = linkCard(page);
		await expect(card).toBeVisible();

		// The fix that decides whether any of this works is stated up front.
		await expect(card).toContainText('127.0.0.1');
		await expect(card).toContainText('reverse proxy or tunnel');

		const token = card.getByLabel('Dashboard token');
		await expect(token).toHaveAttribute('type', 'password');
		await expect(token).toHaveAttribute('autocomplete', 'off');
		// Nothing is prefilled: the server has no endpoint that returns it.
		await expect(token).toHaveValue('');
		await expect(card.getByRole('button', { name: 'Link dashboard' })).toBeDisabled();
	});

	test('enter credentials, then see the probe result the server sent back', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/settings/hermes');
		const card = await fillCredentials(page, 'https://hermes.example.com');

		await card.getByRole('button', { name: 'Link dashboard' }).click();

		const outcome = card.getByTestId('dashboard-link-outcome');
		await expect(outcome).toHaveAttribute('aria-live', 'polite');
		await expect(outcome).toContainText('Dashboard linked.');
		// The 200 is the probe: it lists the jobs it could actually read.
		await expect(outcome).toContainText('2 scheduled jobs');
		await expect(outcome.getByRole('status')).toHaveCount(1);

		const put = api.calls.filter((c) => c.path === '/v1/me/hermes/cron/config');
		expect(put).toHaveLength(1);
		expect(put[0]?.method).toBe('PUT');

		// Write-only: cleared from the field, and nowhere in the rendered page.
		await expect(card.getByLabel('Dashboard token')).toHaveValue('');
		await expect(page.locator('main')).not.toContainText(TOKEN);
		await expect(card.getByTestId('dashboard-link-saved')).toContainText(
			'https://hermes.example.com'
		);

		// Linking refreshes the mirror beneath it — the two are one flow.
		expect(api.calls.filter((c) => c.path === '/v1/hermes/mirror/status').length).toBeGreaterThan(
			1
		);
	});

	test('a dashboard behind the OAuth gate gets the loopback fix, not the code alone', async ({
		page,
		api
	}) => {
		api.override(
			'PUT /v1/me/hermes/cron/config',
			probeFailure('hermes_dashboard_auth_mode_unsupported')
		);
		await gotoApp(page, '/settings/hermes');
		const card = await fillCredentials(page, 'https://hermes.example.com');

		await card.getByRole('button', { name: 'Link dashboard' }).click();

		const outcome = card.getByTestId('dashboard-link-outcome');
		await expect(outcome).toContainText('sign-in page');
		await expect(outcome).toContainText('127.0.0.1');
		await expect(outcome).toContainText('reverse proxy or tunnel');
		// The code is kept so it can be quoted, but it is not the message.
		await expect(outcome).toContainText('hermes_dashboard_auth_mode_unsupported');
		await expect(outcome.getByRole('alert')).toHaveCount(1);

		// The server seals the pair before probing, so the form must not pretend
		// nothing was stored — and it must still not echo the token.
		await expect(card.getByTestId('dashboard-link-saved')).toBeVisible();
		await expect(page.locator('main')).not.toContainText(TOKEN);
	});

	test('a rejected token says so instead of blaming the bind', async ({ page, api }) => {
		api.override('PUT /v1/me/hermes/cron/config', probeFailure('byo_cron_http_401'));
		await gotoApp(page, '/settings/hermes');
		const card = await fillCredentials(page, 'https://hermes.example.com');

		await card.getByRole('button', { name: 'Link dashboard' }).click();

		const outcome = card.getByTestId('dashboard-link-outcome');
		await expect(outcome).toContainText('rejected the token');
		await expect(outcome).not.toContainText('127.0.0.1');
	});

	test('a junk URL is refused in the browser, with no request made', async ({ page, api }) => {
		await gotoApp(page, '/settings/hermes');
		const card = await fillCredentials(page, 'hermes dashboard pls');

		await card.getByRole('button', { name: 'Link dashboard' }).click();

		await expect(card.getByRole('alert')).toContainText('not a URL');
		expect(api.calls.filter((c) => c.path === '/v1/me/hermes/cron/config')).toEqual([]);
	});
});
