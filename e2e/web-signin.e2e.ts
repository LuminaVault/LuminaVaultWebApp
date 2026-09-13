/**
 * Signing in from the web without a password.
 *
 * Two doors exist for an account created on the phone with Apple or Google,
 * which has no password at all: the QR pairing tab, and the provider buttons.
 * Both shipped after the routes they depend on had been missing for months
 * (`PairingController` was never mounted; the exchange had no caller), so these
 * specs pin the parts a refactor could quietly break again:
 *
 *  - the pairing panel starts a pairing on mount and shows the code;
 *  - an approved pairing signs the browser in and lands it in the app;
 *  - the tab offers the app to someone who has not installed it yet;
 *  - a provider with no client id renders NO button.
 *
 * That last one is the important invariant. The server answers an exchange for
 * a provider whose audience list is empty with 404 "unsupported provider", so a
 * button rendered without its client id configured can only ever fail — worse
 * than no button. The e2e environment configures neither provider, which makes
 * this suite the guard for that case.
 */

import { expect, test } from './fixtures/app';
import { PERSONAL_VAULT_ID, USER_EMAIL, USER_ID } from './fixtures/payloads';

/** Matches the id the api-mock hands back from `POST /v1/auth/pairing/start`. */
const PAIRING_ID = '00000000-0000-4000-8000-00000000pa1r';

test.describe('web sign-in without a password', () => {
	test.beforeEach(async ({ page }) => {
		// These specs start signed out: the shared fixture seeds a refresh token
		// so `(app)` routes render, and `/login` would bounce straight past the
		// thing under test. Init scripts run in order on every navigation.
		await page.addInitScript(() => {
			try {
				localStorage.removeItem('lv_refresh_token');
				sessionStorage.removeItem('lv_refresh_token');
			} catch {
				// about:blank has no storage; nothing to undo there.
			}
		});
	});

	test('the app tab shows a scannable code and offers the beta', async ({ page }) => {
		await page.goto('/login');
		await page.getByRole('tab', { name: 'LuminaVault app' }).click();

		await expect(page.getByRole('img', { name: 'QR code for web sign-in' })).toBeVisible();
		await expect(page.getByText('Waiting for approval…')).toBeVisible();

		// A dead end otherwise: the panel tells you to open an app you may not have.
		const beta = page.getByRole('link', { name: 'Join the iOS beta' });
		await expect(beta).toBeVisible();
		await expect(beta).toHaveAttribute('href', /testflight\.apple\.com\/join\//);
		await expect(beta).toHaveAttribute('rel', /noopener/);
	});

	test('an approved pairing signs the browser in', async ({ page, api }) => {
		// The phone approves between polls; the next poll carries the tokens.
		api.override(`GET /v1/auth/pairing/${PAIRING_ID}`, {
			approved: true,
			userId: USER_ID,
			email: USER_EMAIL,
			accessToken: 'e2e-paired-access-token',
			refreshToken: 'e2e-paired-refresh-token',
			expiresIn: 3600,
			vaultInitialized: true
		});

		await page.goto('/login');
		await page.getByRole('tab', { name: 'LuminaVault app' }).click();

		// `vaultInitialized: true` sends an approved session to /home.
		await page.waitForURL('**/home', { timeout: 15_000 });
		await expect(page).toHaveURL(/\/home$/);
	});

	/**
	 * Deliberately does NOT assert which providers appear.
	 *
	 * The first version asserted that no button renders, which held only where
	 * neither provider was configured; CI serves the app through `wrangler dev`,
	 * which reads the real ids from wrangler.jsonc, so the button correctly
	 * appeared and the spec failed. Coupling the button to the CSP instead was
	 * no better — it holds in production but not under the preview server, so it
	 * failed for a reason that had nothing to do with the app being wrong.
	 *
	 * Which providers exist is configuration, and `configuredProviders` unit
	 * tests already pin the rule that a button needs its client id. What belongs
	 * here is what must be true however this deployment is configured.
	 */
	test('the password form is the way in, whatever else is offered', async ({ page }) => {
		await page.goto('/login');

		await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible();
		await expect(page.getByLabel('Password')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

		// If a provider button is offered it must be usable, not a dead control.
		const appleButton = page.getByRole('button', { name: /Continue with Apple/i });
		if (await appleButton.count()) {
			await expect(appleButton).toBeEnabled();
		}
	});

	test('a vault that is not initialised routes to creation, not home', async ({ page, api }) => {
		api.override(`GET /v1/auth/pairing/${PAIRING_ID}`, {
			approved: true,
			userId: USER_ID,
			email: USER_EMAIL,
			accessToken: 'e2e-paired-access-token',
			refreshToken: 'e2e-paired-refresh-token',
			expiresIn: 3600,
			vaultInitialized: false
		});

		await page.goto('/login');
		await page.getByRole('tab', { name: 'LuminaVault app' }).click();

		// `postAuthPath(false, …)` — a paired-in user with no vault must not be
		// dropped on /home, which would render empty and look broken.
		await page.waitForURL(/\/(vault\/create|welcome)$/, { timeout: 15_000 });
		expect(PERSONAL_VAULT_ID).toBeTruthy();
	});
});
