/**
 * The signed-in-app fixture.
 *
 * `test` here behaves like Playwright's, plus:
 *  - a seeded client session, so `(app)` routes stop bouncing to /login;
 *  - a strict offline API (see `api-mock.ts`);
 *  - an assertion, at the end of every test, that nothing hit an unmocked
 *    endpoint and that no uncaught exception reached the page.
 *
 * Both of those checks run in fixture teardown rather than in each spec, so a
 * new spec cannot forget them.
 */

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { ApiMock } from './api-mock';
import { PERSONAL_VAULT_ID, REFRESH_TOKEN, USER_ID } from './payloads';

export type ThemeMode = 'dark' | 'light';

interface Options {
	/** Seeded into `mode-watcher`'s localStorage key before the app boots. */
	themeMode: ThemeMode;
}

interface Fixtures {
	api: ApiMock;
	/** Uncaught page exceptions, asserted empty on teardown. */
	pageErrors: string[];
}

export const test = base.extend<Options & Fixtures>({
	themeMode: ['dark', { option: true }],

	pageErrors: async ({ page }, use) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(`${error.name}: ${error.message}`));
		await use(errors);
		expect(errors, `uncaught page exceptions:\n${errors.join('\n')}`).toEqual([]);
	},

	// `auto` so that no spec can navigate into `(app)` without a seeded session
	// and a strict API behind it, and so the end-of-test checks always run.
	api: [
		async ({ page, baseURL, themeMode, pageErrors }, use) => {
			void pageErrors; // force the listener to attach before any navigation

			const origin = new URL(baseURL ?? 'http://localhost:4173').origin;

			await page.addInitScript(
				({ origin, refreshToken, userId, vaultId, mode }) => {
					try {
						// `SessionStore` reads this in its constructor and again in
						// `hydrateFromStorage()`; it is the only thing standing between a
						// cold tab and an authenticated one. `localStorage` since the
						// W-04 fix — a per-tab token signed users out on every new tab.
						localStorage.setItem('lv_refresh_token', refreshToken);
						// `restoreActiveVault()` keys the active vault on the user id.
						localStorage.setItem(`lv_active_vault_${userId}`, vaultId);
						// Point the shipped runtime override at our own origin so every
						// API call is same-origin and Playwright can route it.
						localStorage.setItem('lv.apiBaseUrl', origin);
						// Seed only. The theme spec flips modes through the app's own
						// Appearance control, and this script re-runs on every
						// navigation — overwriting here would undo it.
						if (localStorage.getItem('mode-watcher-mode') === null) {
							localStorage.setItem('mode-watcher-mode', mode);
						}
					} catch {
						// Opaque origins (about:blank) have no storage; the app has not
						// booted there either, so there is nothing to seed.
					}
				},
				{
					origin,
					refreshToken: REFRESH_TOKEN,
					userId: USER_ID,
					vaultId: PERSONAL_VAULT_ID,
					mode: themeMode
				}
			);

			const mock = new ApiMock(origin);
			await mock.install(page);

			await use(mock);

			expect(
				mock.unmatched,
				`the app called endpoints this mock does not know:\n${mock.describeUnmatched()}`
			).toEqual([]);
		},
		{ auto: true }
	]
});

export { expect };

/* ------------------------------------------------------------- helpers --- */

/** The single `<h1>` the shell owns, via `AppCommandHeader`. */
export function shellTitle(page: Page): Locator {
	return page.locator('header h1');
}

/** The kicker above it — the nav group the route belongs to. */
export function shellEyebrow(page: Page): Locator {
	return page.locator('header h1').locator('xpath=preceding-sibling::p[1]');
}

/**
 * Waits for the `(app)` shell to finish bootstrapping. The layout renders a
 * "Loading…" placeholder until `ensureSessionBootstrapped()` resolves, so
 * asserting on page content before the header exists races the guard.
 */
export async function gotoApp(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await expect(shellTitle(page)).toBeVisible();
}

/**
 * Switches the theme the way a user does — through the Appearance settings
 * page — and waits for `mode-watcher` to restamp the root element.
 */
export async function setThemeViaUi(page: Page, mode: ThemeMode): Promise<void> {
	await gotoApp(page, '/settings/appearance');
	await page.getByRole('button', { name: mode === 'dark' ? 'Dark' : 'Light', exact: true }).click();
	await expectRootIsDark(page, mode === 'dark');
}

/** `mode-watcher` drives the theme by stamping `.dark` on the root element. */
export async function expectRootIsDark(page: Page, isDark: boolean): Promise<void> {
	await expect
		.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')), {
			message: `expected <html> ${isDark ? 'to' : 'not to'} carry the .dark class`
		})
		.toBe(isDark);
}

/**
 * Reads CSS custom properties off the root element, all in one round-trip.
 *
 * Each `page.evaluate` has to be scheduled on the page's main thread, and on
 * `/brain` that thread is busy driving a `3d-force-graph` render loop. On a CI
 * runner there is no GPU, so WebGL falls back to software rasterisation and
 * every frame is expensive enough that evaluates queue behind it. Reading five
 * tokens one at a time meant five of those waits per theme; one batched read
 * costs a single slot.
 */
export function readTokens(page: Page, names: string[]): Promise<Record<string, string>> {
	return page.evaluate((props) => {
		const styles = getComputedStyle(document.documentElement);
		const out: Record<string, string> = {};
		for (const prop of props) out[prop] = styles.getPropertyValue(prop).trim();
		return out;
	}, names);
}

/**
 * Effective colours for an element: its own `color`, and the first opaque
 * background found by compositing every ancestor background over the document
 * background. Returned as `[r, g, b]` triples.
 */
export async function readColors(
	locator: Locator
): Promise<{ color: [number, number, number]; background: [number, number, number] }> {
	return locator.evaluate((element) => {
		// `getComputedStyle` hands back whatever colour space the stylesheet was
		// written in, and Tailwind v4 emits `oklch()` / `oklab()`. Reading the
		// numbers out of those as if they were sRGB channels yields nonsense —
		// `oklch(0.872 0.01 258.338)` would parse as r=0.872, b=258. So the
		// canvas does the conversion instead: it accepts any colour the browser
		// can parse and returns sRGB bytes.
		const canvas = document.createElement('canvas');
		canvas.width = 1;
		canvas.height = 1;
		const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

		/** Paints `value` over an opaque backdrop and reads the result back. */
		const sampleOver = (value: string, backdrop: string): Uint8ClampedArray => {
			ctx.clearRect(0, 0, 1, 1);
			ctx.fillStyle = backdrop;
			ctx.fillRect(0, 0, 1, 1);
			ctx.fillStyle = value;
			ctx.fillRect(0, 0, 1, 1);
			return ctx.getImageData(0, 0, 1, 1).data;
		};

		/**
		 * Alpha and premultiplied colour, derived by sampling the same value over
		 * white and over black. Compositing over an opaque backdrop keeps every
		 * read at full precision, which reading a translucent pixel directly
		 * would not: `getImageData` un-premultiplies, and at alpha 4/255 that
		 * amplifies rounding into visible error.
		 */
		const measure = (value: string): { premultiplied: [number, number, number]; alpha: number } => {
			const onWhite = sampleOver(value, '#ffffff');
			const onBlack = sampleOver(value, '#000000');
			// over white: c·a + 255(1−a);  over black: c·a.  The difference is
			// 255(1−a), which gives alpha without ever needing the unpremultiplied
			// colour, and `onBlack` is already the premultiplied term.
			const alpha = 1 - (onWhite[0] - onBlack[0]) / 255;
			return { premultiplied: [onBlack[0], onBlack[1], onBlack[2]], alpha };
		};

		const over = (
			top: { premultiplied: [number, number, number]; alpha: number },
			bottom: [number, number, number]
		): [number, number, number] => [
			Math.round(top.premultiplied[0] + bottom[0] * (1 - top.alpha)),
			Math.round(top.premultiplied[1] + bottom[1] * (1 - top.alpha)),
			Math.round(top.premultiplied[2] + bottom[2] * (1 - top.alpha))
		];

		const stack: { premultiplied: [number, number, number]; alpha: number }[] = [];
		let node: Element | null = element;
		while (node) {
			stack.push(measure(getComputedStyle(node).backgroundColor));
			node = node.parentElement;
		}
		// `html, body { background: var(--lv-background-base) }` is always opaque,
		// so the bottom of the stack is a real ground colour.
		let background: [number, number, number] = [255, 255, 255];
		for (let i = stack.length - 1; i >= 0; i--) background = over(stack[i], background);

		return { color: over(measure(getComputedStyle(element).color), background), background };
	});
}

/** WCAG relative-luminance contrast ratio between two rgb triples. */
export function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
	const luminance = ([r, g, b]: [number, number, number]) => {
		const channel = (value: number) => {
			const c = value / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		};
		return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
	};
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
}
