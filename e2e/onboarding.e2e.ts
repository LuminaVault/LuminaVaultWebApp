/**
 * A new account meets the funnel before it is asked to create anything.
 *
 * The ordering is the entire point: iOS personalises first and provisions
 * second, and on the web the funnel would be pointless if `/vault/create`
 * still grabbed the user on the way past. These specs pin the route through
 * it, the fact that each step is its own URL (so the browser's back button
 * moves inside the funnel rather than out of it), and that finishing hands
 * off to vault creation.
 *
 * The shared `api` fixture seeds a session whose vault is already initialised,
 * and the funnel deliberately sends such a user to `/home`. Each test therefore
 * overrides the refresh response to describe a brand-new account — which is
 * exactly the state the funnel exists to serve.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, test } from './fixtures/app';
import { authResponse } from './fixtures/payloads';

const FIRST = '/welcome/welcome';

const newAccount = withStatus(200, { ...authResponse, vaultInitialized: false });

test.describe('onboarding funnel', () => {
	test.beforeEach(async ({ page, api }) => {
		api.override('POST /v1/auth/refresh', newAccount);
		await page.addInitScript(() => {
			try {
				localStorage.removeItem('lv_onboarding_completed');
				localStorage.removeItem('lv_onboarding_answers');
			} catch {
				// about:blank has no storage; nothing to clear.
			}
		});
	});

	test('/welcome opens the first step', async ({ page }) => {
		await page.goto('/welcome');
		await expect(page).toHaveURL(/\/welcome\/welcome$/);
		await expect(page.getByRole('heading', { name: 'Give your AI a real brain.' })).toBeVisible();
	});

	test('an unknown step is a 404, not an empty shell', async ({ page }) => {
		const response = await page.goto('/welcome/not-a-real-step');
		expect(response?.status()).toBe(404);
	});

	test('the goal step will not advance until something is picked', async ({ page }) => {
		await page.goto('/welcome/goal');

		const advance = page.getByRole('button', { name: 'Continue' });
		await expect(advance).toBeDisabled();

		await page.getByRole('radio', { name: /Capture ideas/ }).click();
		await expect(advance).toBeEnabled();
	});

	test('a pick survives going back and forward', async ({ page }) => {
		await page.goto('/welcome/goal');
		await page.getByRole('radio', { name: /personal knowledge base/ }).click();
		await page.getByRole('button', { name: 'Continue' }).click();

		await expect(page).toHaveURL(/\/welcome\/pain-points$/);

		// Back is the funnel's own control; it must land on the previous step
		// rather than leaving onboarding.
		await page.getByRole('button', { name: 'Back' }).click();
		await expect(page).toHaveURL(/\/welcome\/goal$/);
		await expect(page.getByRole('radio', { name: /personal knowledge base/ })).toHaveAttribute(
			'aria-checked',
			'true'
		);
	});

	test('the browser back button moves inside the funnel', async ({ page }) => {
		await page.goto(FIRST);
		await page.getByRole('button', { name: 'Show me how →' }).click();
		await expect(page).toHaveURL(/\/welcome\/goal$/);

		await page.goBack();
		await expect(page).toHaveURL(/\/welcome\/welcome$/);
	});

	test('the solution step answers the pain points the user actually picked', async ({ page }) => {
		// Seeded rather than clicked through: the `beforeEach` init script runs on
		// every navigation, so answers picked in the UI would be cleared again by
		// the next `goto`. Init scripts run in order, so this one wins. That the
		// picks persist across navigation is covered by the back/forward spec.
		await page.addInitScript(() => {
			try {
				localStorage.setItem(
					'lv_onboarding_answers',
					JSON.stringify({
						goal: null,
						painPoints: ['genericReplies'],
						agreedCards: [],
						sources: []
					})
				);
			} catch {
				// Without storage this spec cannot run; the assertion will say so.
			}
		});

		await page.goto('/welcome/solution');

		// The answer earned by 'genericReplies', not the generic fallback.
		await expect(page.getByText('SOUL.md mirrors your tone.')).toBeVisible();
		await expect(page.getByText('Specifically, the things you said')).toBeVisible();
	});

	test('finishing hands off to vault creation', async ({ page }) => {
		await page.goto('/welcome/recap');
		await page.getByRole('button', { name: 'Create my vault →' }).click();

		await expect(page).toHaveURL(/\/vault\/create$/);
	});

	test('the funnel does not claim a trial that does not exist', async ({ page }) => {
		// Billing enforcement is off and there is no web trial; the iOS screen
		// this came from ended on "Start my 14-day trial".
		await page.goto('/welcome/recap');
		await expect(page.getByText(/trial/i)).toHaveCount(0);
	});
});
