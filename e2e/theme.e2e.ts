/**
 * Light and dark both actually render.
 *
 * The theme is a `.dark` class on the root element, driven by `mode-watcher`
 * and taught to Tailwind through the `@custom-variant` in
 * `src/routes/layout.css`. Two surfaces were broken in light mode and are
 * guarded here by name, because "the class is present" is not evidence that
 * anything is readable:
 *
 *  - `MarkdownContent` hardcoded `prose-invert`, so every markdown surface —
 *    chat, brain, today, vault — painted near-white text onto a light card.
 *  - `/brain` was dark-only, and `src/lib/brain/graph-3d.ts` samples the
 *    `--lv-graph-*` tokens through `getComputedStyle`, so the canvas followed
 *    whatever the tokens said.
 *
 * Every assertion below is a measurement: computed colours, and the WCAG
 * contrast between text and the surface it sits on.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLIENT_ASSETS = join(ROOT, '.svelte-kit/output/client');

/** Below this, text is not readable against its own background. */
const MIN_TEXT_CONTRAST = 4;
/** Below this, two "different" themes are the same colour. */
const MIN_THEME_DELTA = 40;

function channelDistance(a: [number, number, number], b: [number, number, number]): number {
	return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

function walk(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) out.push(...walk(full));
		else out.push(full);
	}
	return out;
}

test.describe('theme', () => {
	test('the built CSS never falls back to prefers-color-scheme', () => {
		const css = walk(CLIENT_ASSETS).filter((f) => f.endsWith('.css'));
		expect(css.length, 'no CSS in the client build — nothing was checked').toBeGreaterThan(0);

		const offenders = css.filter((file) =>
			readFileSync(file, 'utf8').includes('prefers-color-scheme')
		);
		expect(
			offenders,
			`the theme is a .dark class, not an OS preference. These stylesheets disagree:\n${offenders.join('\n')}`
		).toEqual([]);

		// The reduced-motion queries are legitimate and must survive, so the
		// check above cannot have been a blunt "no media queries" rule.
		const withMotionQueries = css.filter((file) =>
			readFileSync(file, 'utf8').includes('prefers-reduced-motion')
		);
		expect(withMotionQueries.length).toBeGreaterThan(0);
	});

	test('the root element carries .dark in dark mode and drops it in light', async ({ page }) => {
		await gotoApp(page, '/settings/appearance');
		await expectRootIsDark(page, true);

		await setThemeViaUi(page, 'light');
		await expectRootIsDark(page, false);

		await setThemeViaUi(page, 'dark');
		await expectRootIsDark(page, true);
	});

	test('the shell repaints between themes instead of reusing one palette', async ({ page }) => {
		const seen: Record<ThemeMode, [number, number, number]> = {} as never;

		for (const mode of ['dark', 'light'] as ThemeMode[]) {
			await setThemeViaUi(page, mode);
			await gotoApp(page, '/today');

			const title = await readColors(shellTitle(page));
			expect(
				contrastRatio(title.color, title.background),
				`the page title is unreadable in ${mode} mode`
			).toBeGreaterThan(MIN_TEXT_CONTRAST);

			seen[mode] = title.background;
		}

		expect(
			channelDistance(seen.dark, seen.light),
			'light and dark render the same background — the theme is not switching'
		).toBeGreaterThan(MIN_THEME_DELTA);
	});

	test('markdown content stays readable in both themes (MarkdownContent prose-invert)', async ({
		page
	}) => {
		const backgrounds: Record<ThemeMode, [number, number, number]> = {} as never;

		for (const mode of ['dark', 'light'] as ThemeMode[]) {
			await setThemeViaUi(page, mode);
			await gotoApp(page, '/today');

			// The skill output on /today renders through `MarkdownContent`.
			const prose = page.locator('main .prose').first();
			await expect(prose).toBeVisible();

			const paragraph = prose.locator('p').first();
			await expect(paragraph).toBeVisible();

			const { color, background } = await readColors(paragraph);
			expect(
				contrastRatio(color, background),
				`markdown body text is unreadable in ${mode} mode — this is what hardcoded prose-invert looked like`
			).toBeGreaterThan(MIN_TEXT_CONTRAST);

			// The code plate rides theme tokens too; it must not vanish.
			const code = prose.locator('pre code').first();
			await expect(code).toBeVisible();
			const plate = await readColors(code);
			expect(
				contrastRatio(plate.color, plate.background),
				`fenced code is unreadable in ${mode} mode`
			).toBeGreaterThan(MIN_TEXT_CONTRAST);

			backgrounds[mode] = background;
		}

		expect(
			channelDistance(backgrounds.dark, backgrounds.light),
			'the markdown surface is the same colour in both themes'
		).toBeGreaterThan(MIN_THEME_DELTA);
	});

	test('/brain follows the theme instead of being dark-only', async ({ page }) => {
		// This is the only test that loads /brain, and it loads it twice. The
		// route builds a WebGL scene, which a CI runner has to rasterise in
		// software; with the suite's two workers both doing heavy work the page
		// is an order of magnitude slower there than on a developer machine
		// (~4s locally against ~34s on CI). The default 30s budget sat just
		// under that line, so the run failed on the clock rather than on any
		// assertion. Nothing here is waiting on a condition that could hang —
		// every step is web-first — so a wider budget costs nothing on a fast
		// machine and stops a slow one from reporting a false failure.
		test.setTimeout(120_000);

		const tokens: Record<ThemeMode, Record<string, string>> = {} as never;
		const surfaces: Record<ThemeMode, [number, number, number]> = {} as never;

		const GRAPH_TOKENS = [
			'--lv-graph-highlight',
			'--lv-graph-contradicts',
			'--lv-graph-supports',
			'--lv-graph-neutral',
			'--lv-graph-star'
		];

		for (const mode of ['dark', 'light'] as ThemeMode[]) {
			await setThemeViaUi(page, mode);
			await gotoApp(page, '/brain');

			// The HUD label sits on the page's own token-driven background.
			const title = page.locator('main .brain-title');
			await expect(title).toBeVisible();

			const { color, background } = await readColors(title);
			expect(
				contrastRatio(color, background),
				`the brain HUD is unreadable in ${mode} mode`
			).toBeGreaterThan(MIN_TEXT_CONTRAST);

			surfaces[mode] = background;

			tokens[mode] = await readTokens(page, GRAPH_TOKENS);
		}

		expect(
			channelDistance(surfaces.dark, surfaces.light),
			'/brain paints the same background in both themes'
		).toBeGreaterThan(MIN_THEME_DELTA);

		// `graph-3d.ts` samples these through `getComputedStyle`, so if they do
		// not move the canvas cannot follow the theme either.
		for (const token of GRAPH_TOKENS) {
			expect(tokens.dark[token], `${token} is missing from the dark palette`).not.toBe('');
			expect(tokens.light[token], `${token} is missing from the light palette`).not.toBe('');
			expect(
				tokens.light[token],
				`${token} does not change between themes — the 3D graph cannot follow light mode`
			).not.toBe(tokens.dark[token]);
		}
	});
});
