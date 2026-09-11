/**
 * A Space leads to its notes, on the web, without naming another app.
 *
 * `/spaces/[id]` used to end with "Full vault browser for this space ships in
 * Phase 2. For now, use Think or the iOS app to browse notes." — a public page
 * telling a visitor to go and install something else. The vault browser it
 * pointed at already existed at `/vault`; it simply could not be scoped to one
 * Space.
 *
 * This covers both halves of the fix: the Space page offers a way through, and
 * `/vault` honours `?space=` when it arrives.
 */

import { expect, gotoApp, test } from './fixtures/app';

// Matches `spaces[0]` in the API mock — the slug is what the server filters on.
const SPACE_ID = 'space-1';
const SPACE_SLUG = 'work-notes';

test.describe('a space leads to its notes', () => {
	test('the space page sends you to the vault instead of to another app', async ({ page }) => {
		await gotoApp(page, `/spaces/${SPACE_ID}`);

		// The specific copy that used to be here, and the general shape of it.
		await expect(page.getByText(/iOS app/i)).toHaveCount(0);
		await expect(page.getByText(/Phase 2/i)).toHaveCount(0);

		const browse = page.getByRole('link', { name: 'Browse notes' });
		await expect(browse).toBeVisible();
		await expect(browse).toHaveAttribute('href', `/vault?space=${SPACE_SLUG}`);
	});

	test('/vault scopes itself to the space it was opened from', async ({ page }) => {
		await gotoApp(page, `/vault?space=${SPACE_SLUG}`);

		// The filter is visible rather than silent — otherwise a short listing
		// looks like an empty vault.
		await expect(page.getByText(SPACE_SLUG)).toBeVisible();

		// And the listing actually resolved. Asserting only on the chip passes
		// even when the fetch never fires, because the chip renders straight
		// from the URL.
		await expect(page.locator('main')).not.toContainText('Loading…');

		const clear = page.getByRole('link', { name: 'Show all notes' });
		await expect(clear).toBeVisible();
		await expect(clear).toHaveAttribute('href', '/vault');
	});

	test('clearing the filter reloads the full listing', async ({ page }) => {
		await gotoApp(page, `/vault?space=${SPACE_SLUG}`);
		await page.getByRole('link', { name: 'Show all notes' }).click();

		await expect(page).toHaveURL(/\/vault$/);
		await expect(page.locator('main')).not.toContainText('Loading…');
		// The chip is gone, which is what proves the same-route navigation was
		// actually honoured rather than leaving stale filtered state on screen.
		await expect(page.getByRole('link', { name: 'Show all notes' })).toHaveCount(0);
	});
});
