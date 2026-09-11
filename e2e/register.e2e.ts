/**
 * A stranger can create an account on the web and reach their vault.
 *
 * Before this branch the only way in was `/login` with credentials that
 * already existed (audit W-02 / M-02). This walks the whole first-run path:
 * landing CTA → `/register` → `POST /v1/auth/register` → `/vault/create` →
 * `POST /v1/vault/create` → `/home`, with the API mocked by `page.route`.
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

		// Registration signs the user in; a fresh account has no vault yet.
		await expect(page).toHaveURL(/\/vault\/create$/);
		const register = api.calls.find((c) => c.path === '/v1/auth/register');
		expect(register?.method).toBe('POST');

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
		await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
			'href',
			'/forgot-password'
		);
	});

	test('/privacy and /terms are real pages', async ({ page, request }) => {
		for (const path of ['/privacy', '/terms']) {
			const response = await request.get(path);
			expect(response.status(), `${path} status`).toBe(200);
			expect(await response.text()).toContain('Effective 2 September 2026');
		}
		await page.goto('/privacy');
		await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
	});
});
