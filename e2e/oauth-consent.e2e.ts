/**
 * Connecting an app (ChatGPT, Gemini, Claude) by signing in.
 *
 * The app sends the browser to `/oauth/consent?request=…`. Whatever sign-in
 * takes from there, the request must still be in hand at the end, or the person
 * has to start over in the app.
 */

import type { Page } from '@playwright/test';
import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';
import { USER_EMAIL, USER_ID } from './fixtures/payloads';

const ID = '0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9';
const CONSENT = `/oauth/consent?request=${ID}`;
const API = `/v1/oauth/requests/${ID}`;
const APP = 'https://app.example.test/callback';

const request = {
	id: ID,
	clientName: 'ChatGPT',
	redirectHost: 'app.example.test',
	expiresAt: '2030-01-01T00:00:00Z',
	connectedApps: []
};

const tokens = {
	userId: USER_ID,
	email: USER_EMAIL,
	accessToken: 'e2e-access-token',
	refreshToken: 'e2e-refresh-token',
	expiresIn: 3600,
	vaultInitialized: true
};

async function signedOut(page: Page) {
	await page.addInitScript(() => {
		try {
			localStorage.removeItem('lv_refresh_token');
			sessionStorage.removeItem('lv_refresh_token');
		} catch {
			// about:blank has no storage; nothing to undo there.
		}
	});
}

async function signIn(page: Page) {
	await page.getByRole('textbox', { name: 'Email' }).fill(USER_EMAIL);
	await page.getByLabel('Password').fill('correct-horse-battery');
	await page.getByRole('button', { name: 'Sign in' }).click();
}

const heading = (page: Page) =>
	page.getByRole('heading', { name: 'Connect ChatGPT to your vault?' });

test.describe('connecting an app', () => {
	test.beforeEach(async ({ page, api }) => {
		api.override(`GET ${API}`, request);
		api.override(`POST ${API}/approve`, { redirectTo: `${APP}?code=c1&state=s1` });
		api.override(`POST ${API}/deny`, { redirectTo: `${APP}?error=access_denied&state=s1` });
		await page.route('https://app.example.test/**', (route) =>
			route.fulfill({ contentType: 'text/html', body: 'back in the app' })
		);
	});

	test('signed out: sign in, then the same request, then back to the app', async ({
		page,
		api
	}) => {
		await signedOut(page);
		await page.goto(CONSENT);
		await page.waitForURL('**/login?redirect=*');
		await signIn(page);

		await expect(heading(page)).toBeVisible();
		await expect(page.getByText('app.example.test')).toBeVisible();
		for (const name of ['Allow changes', 'Health, Calendar & Reminders']) {
			await expect(page.getByRole('switch', { name })).not.toBeChecked();
		}
		await page.getByRole('button', { name: 'Allow', exact: true }).click();

		await page.waitForURL(`${APP}?code=c1&state=s1`);
		expect(api.callsTo('POST', `${API}/approve`).map((c) => c.body)).toEqual([
			{ access: 'read', allowPersonalData: false, connectedAppGrants: [] }
		]);
	});

	test('a two-factor code in between keeps the request', async ({ page, api }) => {
		api.override('POST /v1/auth/login', { mfaRequired: true, mfaChallengeId: 'challenge-1' });
		api.override('POST /v1/auth/mfa/verify', tokens);
		await signedOut(page);
		await page.goto(CONSENT);
		await page.waitForURL('**/login?redirect=*');
		await signIn(page);
		await page.getByLabel('Authentication code').fill('123456');
		await page.getByRole('button', { name: 'Verify' }).click();
		await expect(heading(page)).toBeVisible();
	});

	test('a new account gets its request back once the vault exists', async ({ page, api }) => {
		api.override('POST /v1/auth/refresh', { ...tokens, vaultInitialized: false });
		await page.addInitScript(() => {
			try {
				localStorage.removeItem('lv_onboarding_completed');
			} catch {
				// about:blank has no storage; nothing to clear.
			}
		});
		await page.goto(CONSENT);
		await page.waitForURL('**/welcome/**');
		expect(await page.evaluate(() => sessionStorage.getItem('lv_after_vault'))).toBe(CONSENT);

		await page.goto('/vault/create');
		await page.getByRole('button', { name: 'Create My Vault' }).click();
		await expect(heading(page)).toBeVisible();
	});

	test('sends exactly what was switched on', async ({ page, api }) => {
		api.override(`GET ${API}`, {
			...request,
			connectedApps: [
				{ id: 'github', name: 'GitHub' },
				{ id: 'linear', name: 'Linear' }
			]
		});
		await page.goto(CONSENT);
		await page.getByLabel('Name in your settings').fill('Work ChatGPT');
		await page.getByRole('switch', { name: 'Allow changes' }).click();
		await page.getByRole('switch', { name: 'Linear' }).click();
		await page.getByRole('button', { name: 'Allow', exact: true }).click();
		await page.waitForURL(`${APP}?code=c1&state=s1`);
		expect(api.callsTo('POST', `${API}/approve`).map((c) => c.body)).toEqual([
			{
				name: 'Work ChatGPT',
				access: 'read_write',
				allowPersonalData: false,
				connectedAppGrants: ['linear']
			}
		]);
	});

	test('a refusal goes back to the app and grants nothing', async ({ page, api }) => {
		await page.goto(CONSENT);
		await page.getByRole('button', { name: "Don't allow" }).click();
		await page.waitForURL(`${APP}?error=access_denied&state=s1`);
		expect(api.callsTo('POST', `${API}/approve`)).toHaveLength(0);
	});

	test('says why a request cannot be answered here', async ({ page, api }) => {
		for (const [status, message, title] of [
			[404, 'oauth_request_expired', 'Request expired'],
			[403, 'oauth_request_wrong_browser', 'Started in another browser'],
			[403, 'oauth_request_wrong_account', 'Started by another account']
		] as const) {
			api.override(`GET ${API}`, withStatus(status, { error: { message } }));
			await page.goto(CONSENT);
			await expect(page.getByRole('heading', { name: title })).toBeVisible();
			await expect(page.getByRole('button', { name: 'Allow', exact: true })).toHaveCount(0);
			await expect(page.getByRole('link', { name: 'Go to LuminaVault' })).toBeVisible();
		}
	});
});

test.describe('a destination that is no page here', () => {
	for (const target of ['/%09/example.com', '//example.com', '/no-such-page']) {
		test(`signed in, ${target} ends up home`, async ({ page }) => {
			await page.goto(`/login?redirect=${encodeURIComponent(decodeURIComponent(target))}`);
			await expect(page).toHaveURL(/localhost:\d+\/home$/);
		});
	}
});

test.describe('the instructions in Settings', () => {
	test('show when the server offers sign-in, with its own address', async ({ page, api }) => {
		api.override('GET /.well-known/oauth-protected-resource', {
			resource: 'https://api.example.test/v1/mcp'
		});
		await gotoApp(page, '/settings/agent-connections');
		await page.getByText('ChatGPT', { exact: true }).click();
		await expect(page.getByText('Paste the address below as the server URL')).toBeVisible();
		await expect(page.getByText('https://api.example.test/v1/mcp')).toBeVisible();
	});

	test('stay hidden when it does not', async ({ page, api }) => {
		await gotoApp(page, '/settings/agent-connections');
		await expect
			.poll(() => api.callsTo('GET', '/.well-known/oauth-protected-resource').length)
			.toBe(1);
		await expect(page.getByText('Connect ChatGPT, Gemini or Claude')).toHaveCount(0);
	});
});
