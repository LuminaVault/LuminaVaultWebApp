/**
 * A stranger can create an account on the web and reach their vault.
 *
 * Before this branch the only way in was `/login` with credentials that
 * already existed (audit W-02 / M-02). This walks the whole first-run path:
 * landing CTA → `/register` → `POST /v1/auth/register` → the onboarding funnel
 * → `/vault/create` → `POST /v1/vault/create` → `/home`, with the API mocked by
 * `page.route`.
 *
 * The shared `api` fixture seeds a refresh token so `(app)` specs start
 * signed in; a registration test must start signed out, so the seed is
 * undone with a later init script (they run in order, on every navigation).
 */

import { withStatus } from './fixtures/api-mock';
import { expect, shellTitle, test } from './fixtures/app';
import { USER_EMAIL } from './fixtures/payloads';

test.describe('account creation', () => {
	test.beforeEach(async ({ page }) => {
		await page.addInitScript(() => {
			try {
				localStorage.removeItem('lv_refresh_token');
				sessionStorage.removeItem('lv_refresh_token');
			} catch {
				// about:blank has no storage; nothing to undo there.
			}
		});
	});

	test('landing sends a stranger to /register, not /login', async ({ page }) => {
		await page.goto('/?stay=1');
		const hero = page.locator('main').getByRole('link', { name: 'Create your vault' }).first();
		await expect(hero).toBeVisible();
		await expect(hero).toHaveAttribute('href', '/register');
		await expect(page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute(
			'href',
			'/login'
		);
		await expect(page.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
		await expect(page.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
	});

	test('register → create vault → home', async ({ page, api }) => {
		await page.goto('/register');
		await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

		// Client-side validation first: nothing is sent for a bad username.
		await page.getByLabel('Email').fill(USER_EMAIL);
		await page.getByLabel('Username').fill('Ada_Lovelace');
		await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery');
		await page.getByLabel('Repeat password').fill('correct-horse-battery');
		await page.getByRole('button', { name: 'Create account' }).click();
		await expect(page.getByText('Use a hyphen instead of an underscore.')).toBeVisible();
		expect(api.calls.filter((c) => c.path === '/v1/auth/register')).toHaveLength(0);

		await page.getByLabel('Username').fill('Ada-Lovelace');
		await page.getByRole('button', { name: 'Create account' }).click();

		// Registration signs the user in. A fresh account is sent through the
		// onboarding funnel first — personalise, then provision — rather than
		// straight at a "create your vault" button it has no context for.
		await expect(page).toHaveURL(/\/welcome\/welcome$/);
		const register = api.calls.find((c) => c.path === '/v1/auth/register');
		expect(register?.method).toBe('POST');

		// Walked with the funnel's own controls, never `page.goto`: this spec's
		// init script strips the refresh token on every navigation to start
		// signed out, so a full reload here would log the new user straight back
		// out. Clicking through is also the honest end-to-end — it proves the
		// whole funnel is traversable, not just that its last screen renders.
		await page.getByRole('button', { name: 'Show me how →' }).click();

		await page.getByRole('radio', { name: /Capture ideas/ }).click();
		await page.getByRole('button', { name: 'Continue' }).click();

		await page.getByRole('checkbox', { name: /5 different apps/ }).click();
		await page.getByRole('button', { name: 'Continue' }).click();

		await page.getByRole('button', { name: 'Continue' }).click(); // social proof

		for (const statement of ["That's me", 'Not me', 'Not me', 'Not me']) {
			await page.getByRole('button', { name: statement, exact: true }).click();
		}
		await page.getByRole('button', { name: 'Continue' }).click();

		await page.getByRole('button', { name: 'Show me more' }).click(); // solution

		await page.getByRole('checkbox', { name: /Manual notes/ }).click();
		await page.getByRole('button', { name: 'Continue' }).click();

		// The processing beat reveals its own button when it settles.
		await page.getByRole('button', { name: 'Continue' }).click();

		await page.getByRole('button', { name: 'Create my vault →' }).click();

		await expect(page).toHaveURL(/\/vault\/create$/);
		await page.getByRole('button', { name: 'Create My Vault' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(shellTitle(page)).toBeVisible();
		expect(api.calls.some((c) => c.method === 'POST' && c.path === '/v1/vault/create')).toBe(true);
	});

	test('the server saying "taken" is shown as such', async ({ page, api }) => {
		api.override(
			'POST /v1/auth/register',
			withStatus(409, { error: 'conflict', message: 'username already taken' })
		);
		await page.goto('/register');
		await page.getByLabel('Email').fill(USER_EMAIL);
		await page.getByLabel('Username').fill('ada');
		await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery');
		await page.getByLabel('Repeat password').fill('correct-horse-battery');
		await page.getByRole('button', { name: 'Create account' }).click();
		await expect(page.getByRole('alert')).toHaveText('That username is already taken.');
		await expect(page).toHaveURL(/\/register$/);
	});

	test('login offers the way in for people without an account', async ({ page }) => {
		await page.goto('/login');
		await expect(page.getByRole('link', { name: 'Create account' })).toHaveAttribute(
			'href',
			'/register'
		);
		// No email provider in production, so a reset code would never arrive.
		await expect(page.getByRole('link', { name: 'Forgot password? Email us' })).toHaveAttribute(
			'href',
			/^mailto:/
		);
	});

	test('vault creation, signed out, asks for a sign-in', async ({ page }) => {
		await page.goto('/vault/create');
		await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible();
		await expect(page).toHaveURL(/\/login$/);
	});

	test('/privacy, /terms and /support are real pages', async ({ page, request }) => {
		for (const path of ['/privacy', '/terms', '/support']) {
			const response = await request.get(path);
			expect(response.status(), `${path} status`).toBe(200);
			const html = await response.text();
			expect(html).toContain('Effective 23 December 2026');
			// The operator's name was once a `{{…}}` placeholder on the live pages.
			expect(html, `${path} placeholder`).not.toContain('{{');
			if (path !== '/support') expect(html).toContain('operated by FC2S');
		}
		await page.goto('/privacy');
		await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Google services you connect' })).toBeVisible();
		// The App Privacy answers on the App Store name these three.
		await expect(page.getByText('your phone number if you sign in with one')).toBeVisible();
		await expect(page.getByText(/^Voice recordings: .* does not keep the audio/)).toBeVisible();
		await expect(
			page.getByText(/^Location: only when you turn it on .* keep only your last location/)
		).toBeVisible();
	});
});
