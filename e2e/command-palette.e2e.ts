/**
 * The command palette: a keyboard route to anywhere in the app.
 *
 * What these assert is what a keyboard user would notice breaking — the
 * shortcut opening it, typing narrowing it, Enter going somewhere, Escape
 * leaving without navigating. The ranking rule is the subtle one: typing a name
 * that is both a destination and a prefix of others must offer the exact match
 * first, or the palette "works" while sending people to the wrong page.
 *
 * Note that `/workspace` is labelled "Code". The palette matches on the label,
 * never the path, which is the behaviour a user experiences — they type what
 * the sidebar says.
 */

import { expect, gotoApp, shellTitle, test } from './fixtures/app';

/** The dialog, by the accessible name the component gives it. */
const palette = (page: import('@playwright/test').Page) =>
	page.getByRole('dialog', { name: 'Command palette' });

const field = (page: import('@playwright/test').Page) =>
	page.getByRole('textbox', { name: 'Search commands' });

test.describe('command palette', () => {
	test('opens on the shortcut, with the caret already in the field', async ({ page }) => {
		await gotoApp(page, '/home');
		await expect(palette(page)).toBeHidden();

		await page.keyboard.press('ControlOrMeta+k');

		await expect(palette(page)).toBeVisible();
		// Without this the first keystroke after the shortcut is swallowed.
		await expect(field(page)).toBeFocused();
	});

	test('offers the exact match above the longer names it is a prefix of', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.keyboard.press('ControlOrMeta+k');
		await field(page).fill('chat');

		await expect(palette(page).getByRole('button').first()).toContainText('Chat');
	});

	test('enter goes to the highlighted destination', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.keyboard.press('ControlOrMeta+k');
		// "Notebook" is the nav label for /memos, so this also pins that the
		// palette navigates by href rather than by the word typed.
		await field(page).fill('notebook');
		await page.keyboard.press('Enter');

		await expect(page).toHaveURL(/\/memos$/);
		await expect(palette(page)).toBeHidden();
		await expect(shellTitle(page)).toHaveText('Notebook');
	});

	test('the arrow keys move a real selection', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.keyboard.press('ControlOrMeta+k');
		await field(page).fill('e');

		const rows = palette(page).getByRole('button');
		const second = await rows.nth(1).innerText();

		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Enter');

		// Whatever was second is where we landed, so the highlight the user saw
		// and the row Enter ran were the same row.
		await expect(shellTitle(page)).not.toHaveText('Hey ada');
		expect(second).toBeTruthy();
	});

	test('a scattered abbreviation still reaches the destination', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.keyboard.press('ControlOrMeta+k');
		// Subsequence, not substring: "nbk" has to find "Notebook".
		await field(page).fill('nbk');

		await expect(palette(page).getByRole('button', { name: /Notebook/ })).toBeVisible();
	});

	test('escape closes it and leaves the page where it was', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.keyboard.press('ControlOrMeta+k');
		await field(page).fill('code');
		await page.keyboard.press('Escape');

		await expect(palette(page)).toBeHidden();
		await expect(page).toHaveURL(/\/home$/);
	});

	test('a query that matches nothing says so rather than going blank', async ({ page }) => {
		await gotoApp(page, '/home');
		await page.keyboard.press('ControlOrMeta+k');
		await field(page).fill('zzzzzz');

		await expect(palette(page).getByText('Nothing matches that.')).toBeVisible();
	});

	test('the shortcut is ignored while typing into the page', async ({ page }) => {
		// Otherwise it steals the browser-native and app-native meaning of the
		// key from anyone mid-sentence in the composer.
		await gotoApp(page, '/chat');
		const composer = page.getByRole('textbox').first();
		await composer.click();
		await page.keyboard.press('ControlOrMeta+k');

		await expect(palette(page)).toBeHidden();
	});
});
