/**
 * The landing page offers the native apps without losing the web CTA.
 *
 * The page already carried three "Create your vault" CTAs before these buttons
 * existed. The web app is the thing a visitor can actually use today, so the
 * risk of adding app buttons is that they outrank it — this pins the ordering
 * so a later styling change cannot quietly demote signup.
 *
 * Deliberately not asserting which platforms are live: `APP_LINKS` starts with
 * both pending and each becomes a real anchor the moment a store URL is filled
 * in. Asserting "both are coming soon" would fail on the day of the good news.
 * The per-state rendering is covered by `AppLinks.svelte.test.ts`.
 */

import { expect, test } from './fixtures/app';

test.describe('landing app links', () => {
	test.beforeEach(async ({ page }) => {
		// The landing page bounces signed-in visitors to /home; the shared
		// fixture seeds a session, so start signed out like a stranger would.
		await page.addInitScript(() => {
			try {
				localStorage.removeItem('lv_refresh_token');
				sessionStorage.removeItem('lv_refresh_token');
			} catch {
				// about:blank has no storage; nothing to undo.
			}
		});
	});

	test('both platforms are offered under the hero', async ({ page }) => {
		await page.goto('/?stay=1');

		const apps = page.getByRole('list', { name: 'Mobile apps' });
		await expect(apps).toBeVisible();
		await expect(apps.getByRole('listitem')).toHaveCount(2);
		// A live store link is an official badge, so its name is the image's alt
		// text; a pending one is a muted badge with its label as visible text.
		const ios = apps.getByText(/iOS/i).or(apps.getByAltText(/iOS|App Store/i));
		const android = apps
			.getByText(/Android|Google Play/i)
			.or(apps.getByAltText(/Android|Google Play/i));
		await expect(ios.filter({ visible: true }).first()).toBeVisible();
		await expect(android.filter({ visible: true }).first()).toBeVisible();
	});

	test('no app button links anywhere dead', async ({ page }) => {
		await page.goto('/?stay=1');

		// An anchor with an empty or "#" href is the failure mode a muted
		// "coming soon" state exists to avoid.
		for (const href of await page
			.getByRole('list', { name: 'Mobile apps' })
			.getByRole('link')
			.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href')))) {
			expect(href).toBeTruthy();
			expect(href).not.toBe('#');
		}
	});

	test('creating a vault is still the primary action', async ({ page }) => {
		await page.goto('/?stay=1');

		const hero = page.locator('main').getByRole('link', { name: 'Create your vault' }).first();
		await expect(hero).toBeVisible();
		await expect(hero).toHaveAttribute('href', '/register');

		// The signup CTA must come before the app buttons in the document, which
		// is what a screen reader and a keyboard user traverse.
		const apps = page.getByRole('list', { name: 'Mobile apps' });
		await expect(apps).toBeVisible();
		const ordering = await hero.evaluate(
			(cta, list) =>
				cta.compareDocumentPosition(list as Node) & Node.DOCUMENT_POSITION_FOLLOWING
					? 'after'
					: 'before',
			await apps.elementHandle()
		);
		expect(ordering).toBe('after');
	});
});
