/**
 * Every settings section is reachable on a phone, through the phone UI.
 *
 * Below `md` the section rail is `hidden`, and until this branch nothing
 * replaced it: sub-pages relied on a hand-copied "← Settings" button, the
 * three gateway detail pages had none at all, and `data-access`,
 * `notifications`, `plugins` and `soul` had no inbound link from anywhere in
 * the product. `settings/+layout.svelte` now owns a sheet picker for that
 * viewport.
 *
 * These tests therefore never navigate by URL. They open the picker and click,
 * which is the only thing that proves the destination is actually reachable.
 */

import type { Page } from '@playwright/test';
import { expect, gotoApp, shellTitle, test } from './fixtures/app';
import { PREVIOUSLY_ORPHANED, SETTINGS_DESTINATIONS } from './fixtures/routes';

const INTERNAL = SETTINGS_DESTINATIONS.filter((s) => !s.external && !s.offsite);
const EXTERNAL = SETTINGS_DESTINATIONS.filter((s) => s.external);

/**
 * The settings layout's section picker.
 *
 * Scoped to `main` on purpose: the mobile dock's "More" button also carries
 * `aria-haspopup="dialog"`, and an unscoped selector matches both. The dock is
 * rendered outside the shell's `<main>` (`src/routes/(app)/+layout.svelte`),
 * so this is the one control the settings layout owns.
 */
function settingsPicker(page: Page) {
	return page.locator('main button[aria-haspopup="dialog"]');
}

/**
 * Opens the sheet picker and returns its nav. The trigger is the one control
 * the layout renders above the content on phones, labelled with the section
 * you are currently on.
 */
async function openPicker(page: Page) {
	const picker = settingsPicker(page);
	await expect(picker).toBeVisible();
	await expect(picker).toHaveAttribute('aria-expanded', 'false');
	await picker.click();

	const nav = page.locator('nav[aria-label="All settings"]');
	await expect(nav).toBeVisible();
	return nav;
}

test.describe('settings on a 375px viewport', () => {
	test('the desktop rail is hidden, so the picker is the only way through', async ({ page }) => {
		await gotoApp(page, '/settings');

		expect(page.viewportSize()?.width).toBe(375);
		await expect(page.locator('nav[aria-label="Settings"]')).toBeHidden();
		await expect(settingsPicker(page)).toBeVisible();
	});

	test('the picker lists exactly the documented sections, in group order', async ({ page }) => {
		await gotoApp(page, '/settings');
		const nav = await openPicker(page);

		const entries = await nav.locator('a').evaluateAll((links) =>
			links.map((link) => ({
				// The attribute, not the resolved URL: off-site rows (https, mailto)
				// have no meaningful pathname.
				href: link.getAttribute('href') ?? '',
				title: (link.textContent ?? '').trim()
			}))
		);

		// The first entry is the overview link the layout adds above the groups.
		expect(entries[0]).toEqual({ href: '/settings', title: 'Overview' });
		expect(entries.slice(1)).toEqual(
			SETTINGS_DESTINATIONS.map(({ href, title }) => ({ href, title }))
		);

		const groups = [...new Set(SETTINGS_DESTINATIONS.map((s) => s.group))];
		await expect(nav.locator('[data-nav-group]')).toHaveText(groups);
	});

	test('every in-settings section is reachable by opening the picker and clicking', async ({
		page
	}) => {
		// Fifteen picker-open/navigate round trips in one test.
		test.slow();
		await gotoApp(page, '/settings');

		// Chained on purpose: after the first hop the picker has to keep working
		// from inside a sub-page, which is exactly what the old layout got wrong.
		for (const section of INTERNAL) {
			const nav = await openPicker(page);
			await nav.locator(`a[href="${section.href}"]`).click();

			await expect(page).toHaveURL(new RegExp(`${section.href}$`));
			await expect(shellTitle(page)).toHaveText(section.heading);
			await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
			// The sheet closed behind us.
			await expect(page.locator('nav[aria-label="All settings"]')).toBeHidden();
		}
	});

	for (const orphan of PREVIOUSLY_ORPHANED) {
		const section = INTERNAL.find((s) => s.href === orphan)!;

		test(`${orphan} — previously unreachable — is linked from the picker`, async ({ page }) => {
			await gotoApp(page, '/settings');
			const nav = await openPicker(page);

			const link = nav.locator(`a[href="${orphan}"]`);
			await expect(
				link,
				`${orphan} has no inbound link in the mobile settings picker — it is orphaned again`
			).toHaveCount(1);

			await link.click();
			await expect(page).toHaveURL(new RegExp(`${orphan}$`));
			await expect(shellTitle(page)).toHaveText(section.heading);
			await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
		});
	}

	for (const section of EXTERNAL) {
		test(`${section.href} is offered from the picker and marked as leaving settings`, async ({
			page
		}) => {
			await gotoApp(page, '/settings');
			const nav = await openPicker(page);

			const link = nav.locator(`a[href="${section.href}"]`);
			await expect(link).toHaveCount(1);
			await expect(link.locator('[aria-label="Leaves settings"]')).toHaveCount(1);

			await link.click();
			await expect(page).toHaveURL(new RegExp(`${section.href}$`));
			await expect(shellTitle(page)).toHaveText(section.heading);
		});
	}
});
