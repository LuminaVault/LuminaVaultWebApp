/**
 * Every nav destination resolves, renders its own page, and is named by the
 * shell.
 *
 * Before this branch the app had three disagreeing navigation lists and 11 of
 * 22 routes appeared in none of them, so "does this route still render?" had
 * no answer anywhere in CI. `src/lib/navigation/sections.ts` is now the single
 * source of truth; this spec is the thing that notices when a destination
 * stops working.
 */

import { expect, gotoApp, shellEyebrow, shellTitle, test } from './fixtures/app';
import {
	NAV_DESTINATIONS,
	NAV_GROUP_ORDER,
	PARKED_DESTINATIONS,
	PARKED_SETTINGS,
	UNSHIPPED_DESTINATIONS
} from './fixtures/routes';

test.describe('navigation', () => {
	test('the sidebar renders exactly the documented destinations, in group order', async ({
		page
	}) => {
		await gotoApp(page, '/home');

		const nav = page.locator('nav[aria-label="Sections"]');
		// These two arrive with their own requests; the list is read once, below.
		await expect(nav.getByRole('link', { name: 'Teams', exact: true })).toBeVisible();
		await expect(nav.getByRole('link', { name: 'Community', exact: true })).toBeVisible();

		const hrefs = await nav.locator('a').evaluateAll((links) =>
			links.map((link) => ({
				href: new URL((link as HTMLAnchorElement).href).pathname,
				label: (link.textContent ?? '').trim()
			}))
		);

		expect(hrefs).toEqual(NAV_DESTINATIONS.map(({ href, label }) => ({ href, label })));

		await expect(nav.locator('p.lv-kicker')).toHaveText(NAV_GROUP_ORDER);
	});

	for (const destination of NAV_DESTINATIONS) {
		test(`${destination.href} renders and the shell names it`, async ({ page }) => {
			await gotoApp(page, destination.href);

			// Landed where we asked, and not on an error page.
			await expect(page).toHaveURL(new RegExp(`${destination.href}$`));

			// The shell owns the one and only h1, and it names this route.
			await expect(page.locator('h1')).toHaveCount(1);
			await expect(shellTitle(page)).toHaveText(destination.title);
			// Chat swaps the shell's title bar for the Muse header, which has
			// an h1 but no eyebrow; its group is still asserted by the sidebar.
			if (destination.href !== '/chat') {
				await expect(shellEyebrow(page)).toHaveText(destination.group);
			}

			// The sidebar agrees about where we are.
			await expect(
				page.locator(`nav[aria-label="Sections"] a[href="${destination.href}"]`)
			).toHaveAttribute('aria-current', 'page');

			// Exactly one `main` landmark. Four pages used to render their own
			// `<main>` inside the shell's, which is invalid and leaves assistive
			// tech with two "main content" regions to choose between.
			await expect(page.locator('main')).toHaveCount(1);

			// The page body rendered something of its own, and nothing in it is
			// shouting an error. `role="alert"` is what `StatePanel` uses for a
			// failed load (`src/lib/components/parity/StatePanel.svelte`).
			const main = page.locator('main');
			await expect(main).toBeVisible();
			await expect(main.getByRole('alert')).toHaveCount(0);
			await expect(main).not.toContainText('Loading…');
			expect((await main.innerText()).trim().length).toBeGreaterThan(0);
		});
	}

	for (const destination of [...UNSHIPPED_DESTINATIONS, ...PARKED_DESTINATIONS]) {
		test(`${destination.href} has no link, and its route still renders`, async ({ page }) => {
			await gotoApp(page, destination.href);

			await expect(shellTitle(page)).toHaveText(destination.title);
			await expect(shellEyebrow(page)).toHaveText(destination.group);
			await expect(
				page.locator(`nav[aria-label="Sections"] a[href="${destination.href}"]`)
			).toHaveCount(0);
			await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
		});
	}

	for (const section of PARKED_SETTINGS) {
		test(`${section.href} has no link, and its route still renders`, async ({ page }) => {
			await gotoApp(page, section.href);

			await expect(shellTitle(page)).toHaveText(section.heading);
			await expect(
				page.locator(`nav[aria-label="Settings"] a[href="${section.href}"]`)
			).toHaveCount(0);
			await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
		});
	}

	test('Teams leaves the sidebar for someone who is in no team', async ({ page, api }) => {
		// The mocked vault list holds only the personal vault already.
		api.override('GET /v1/teams', []);
		await gotoApp(page, '/teams');

		await expect(shellTitle(page)).toHaveText('Teams');
		const nav = page.locator('nav[aria-label="Sections"]');
		// The vault's name arrives with the team list. Before that, no link proves nothing.
		await expect(page.locator('main').getByRole('heading', { name: 'Personal' })).toBeVisible();
		await expect(nav.getByRole('link', { name: 'Teams', exact: true })).toHaveCount(0);
	});
});
