/**
 * Every palette actually renders, in both modes, and stays readable.
 *
 * Mode and palette are two independent axes, which is exactly where this can go
 * wrong: a variant block written only for dark leaves the light palette in
 * charge, so the app stays legible and the bug is invisible to a contrast
 * check. So these measure both — that the text is readable, *and* that the
 * palette on screen is the one that was picked.
 *
 * Unlike `e2e/fixtures/routes.ts`, this imports the registry rather than
 * mirroring it: `themes.ts` pulls in no components, and drift between the
 * registry and the stylesheet is already guarded much more cheaply in
 * `src/lib/theme/themes.test.ts`. Importing means a fifth palette is covered
 * here the day it is added.
 */

import {
	contrastRatio,
	expect,
	expectRootIsDark,
	gotoApp,
	readColors,
	readTokens,
	setThemeViaUi,
	shellTitle,
	test,
	type ThemeMode
} from './fixtures/app';
import { DEFAULT_VARIANT, themeVariants } from '../src/lib/theme/themes';

/** Below this, text is not readable against its own background. */
const MIN_TEXT_CONTRAST = 4;
/** Below this, two "different" palettes are the same colour. */
const MIN_PALETTE_DELTA = 30;

function channelDistance(a: [number, number, number], b: [number, number, number]): number {
	return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

/** Picks a palette the way a user does, through Appearance. */
async function setPaletteViaUi(page: import('@playwright/test').Page, label: string) {
	await gotoApp(page, '/settings/appearance');
	await page.getByRole('button', { name: new RegExp(`^${label}`) }).click();
}

test.describe('theme variants', () => {
	for (const theme of themeVariants) {
		for (const mode of ['dark', 'light'] as ThemeMode[]) {
			test(`${theme.label} in ${mode} keeps the shell readable`, async ({ page }) => {
				await setThemeViaUi(page, mode);
				await setPaletteViaUi(page, theme.label);
				await gotoApp(page, '/home');

				// The mode axis did not get undone by the palette axis.
				await expectRootIsDark(page, mode === 'dark');

				const { color, background } = await readColors(shellTitle(page));
				expect(
					contrastRatio(color, background),
					`${theme.label} / ${mode}: the page title is not readable on its own background`
				).toBeGreaterThan(MIN_TEXT_CONTRAST);
			});
		}
	}

	test('each palette paints a different accent, rather than all resolving to the default', async ({
		page
	}) => {
		const seen: Record<string, [number, number, number]> = {};

		for (const theme of themeVariants) {
			await setPaletteViaUi(page, theme.label);
			const { '--lv-primary-rgb': primary } = await readTokens(page, ['--lv-primary-rgb']);
			expect(primary, `${theme.label} did not define --lv-primary-rgb`).toBeTruthy();
			seen[theme.label] = primary.split(/\s+/).map(Number) as [number, number, number];
		}

		const labels = Object.keys(seen);
		for (let i = 0; i < labels.length; i++) {
			for (let j = i + 1; j < labels.length; j++) {
				expect(
					channelDistance(seen[labels[i]], seen[labels[j]]),
					`${labels[i]} and ${labels[j]} are the same colour`
				).toBeGreaterThan(MIN_PALETTE_DELTA);
			}
		}
	});

	// The motif utilities used to tint with literal cyan and amber, so a glass
	// card kept its cyan edge in every palette. They read the channel tokens now,
	// and this is what says so.
	test('the motif utilities follow the palette, not a hardcoded cyan', async ({ page }) => {
		const borderFor = async (label: string) => {
			await setPaletteViaUi(page, label);
			await gotoApp(page, '/home');
			const tokens = await readTokens(page, ['--lv-surface-stroke', '--lv-primary-rgb']);
			return tokens;
		};

		const base = await borderFor('Memory Keeper');
		const other = await borderFor('Verdant');

		expect(other['--lv-surface-stroke']).not.toBe(base['--lv-surface-stroke']);
		expect(other['--lv-primary-rgb']).not.toBe(base['--lv-primary-rgb']);
	});

	test('the choice survives a reload', async ({ page }) => {
		await setPaletteViaUi(page, 'Ember');
		await gotoApp(page, '/home');
		await page.reload();
		await expect(shellTitle(page)).toBeVisible();

		// Stamped on the root element, which is what the inline script in
		// app.html does before the first paint.
		await expect(page.locator('html')).toHaveAttribute('data-lv-theme', 'ember');
	});

	// `palette.css` defines the default at bare `:root`, so stamping it would
	// point at a block that does not exist.
	test('the default palette is an absence, not an attribute', async ({ page }) => {
		await setPaletteViaUi(page, 'Violet');
		await expect(page.locator('html')).toHaveAttribute('data-lv-theme', 'violet');

		const fallback = themeVariants.find((t) => t.id === DEFAULT_VARIANT)!;
		await setPaletteViaUi(page, fallback.label);
		await expect(page.locator('html')).not.toHaveAttribute('data-lv-theme', /.*/);
	});

	test('switching mode keeps the palette', async ({ page }) => {
		await setPaletteViaUi(page, 'Verdant');
		await setThemeViaUi(page, 'light');

		await expect(page.locator('html')).toHaveAttribute('data-lv-theme', 'verdant');
		await expectRootIsDark(page, false);
	});
});
