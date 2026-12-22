/**
 * The reduced-motion promise, measured rather than reasoned about.
 *
 * A Svelte JS transition is created in script — `element.animate()` with
 * keyframes the compiler generated. Unlike a CSS animation there is no
 * stylesheet behind it, so `@media (prefers-reduced-motion: reduce)` cannot
 * catch one that slips through: the gate in `$lib/motion` is the whole
 * guarantee. This file is the only thing that checks it.
 *
 * ## Why this does not use `test.use({ reducedMotion: 'reduce' })`
 *
 * Because on Playwright 1.61.0 that silently does nothing. The option is
 * dropped on its way to the context and the page reports no preference at all,
 * while `page.emulateMedia()` on the same version works. CI installed 1.61.0
 * from `bun.lock` while local `npm install` resolved `^1.60.0` to 1.63.0, so
 * the guided-start mascot specs failed on CI for two runs against a premise
 * that was false — the app was behaving correctly the whole time. The version
 * is pinned now, but the lesson is that the preference has to be *asserted*,
 * not assumed: see `transformsWrittenUnder`, which refuses to continue if the
 * browser did not accept it.
 *
 * ## Why every assertion runs twice
 *
 * The spec this replaces asserted "nothing moved" in a state where nothing
 * could have moved, and so would have passed against a gate wired shut in
 * either direction. Here each measurement is taken under `reduce` *and* under
 * `no-preference`, and the two must disagree. A gate stuck closed fails the
 * no-preference half; a gate stuck open fails the reduce half; an emulation
 * that never applies fails the guard before either.
 */

import { expect, gotoApp, test } from './fixtures/app';
import { onboardingFresh } from './fixtures/payloads';

type Preference = 'reduce' | 'no-preference';

/**
 * Routes whose entrance is a JS transition.
 *
 * `/spaces` is where `flyUp` actually runs — measured, not assumed: entering it
 * writes `translateY` animations when motion is allowed. `/dashboard` runs it
 * too, but this walks the sidebar and the dashboard is no longer in it.
 * `/chat` is walked because its empty state carries a
 * `transition:fly`; it did not fire in this scenario, so it is here to catch a
 * regression rather than as proof of present coverage.
 *
 * Not covered: `slideInX` (needs a streamed chat message) and `scaleFade`
 * (currently imported by nothing). Both are gated by the same
 * `shouldReduceMotion()` call these routes exercise.
 */
const ANIMATED_ROUTES = ['/spaces', '/chat'] as const;

/**
 * Every script-driven translate the page actually runs, recorded from before
 * the app boots. Installed through `addInitScript` so it survives navigation
 * and is in place for the first frame — sampling after the fact would race the
 * animation it is trying to observe.
 *
 * It watches two things, because the app animates in two ways. A Svelte
 * transition that supplies `css` is compiled to keyframes and played with
 * `element.animate()`, so it appears in the Web Animations API and never
 * touches the `style` attribute — watching styles alone finds nothing and
 * looks like a pass, which is exactly what the first draft of this file did.
 * A `Spring` or `Tween` is the opposite: no Animation object, just the `style`
 * attribute rewritten every frame.
 *
 * `CSSAnimation`/`CSSTransition` are skipped deliberately. Those come from the
 * stylesheet, where `@media (prefers-reduced-motion: reduce)` can and does turn
 * them off; what is left is exactly the class of motion that has no fallback.
 */
const RECORDER = () => {
	const moved: string[] = [];
	(window as unknown as { __lvMoved: string[] }).__lvMoved = moved;
	const seen = new WeakSet<Animation>();
	const translate = /translate[XY]?\(\s*(-?\d*\.?\d+)px/;

	/*
	 * The second kind of script-driven motion, which the animation scan below
	 * cannot see: `Spring` and `Tween` from `svelte/motion` do not create an
	 * Animation at all. They tick a value and Svelte rewrites the `style`
	 * attribute each frame, so they show up as one element taking many distinct
	 * values in quick succession. One or two writes is a value being set; a
	 * dozen is a bar sliding across the screen.
	 */
	const values = new WeakMap<Element, Set<string>>();
	new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			const element = mutation.target as Element;
			const style = element.getAttribute?.('style');
			if (!style) continue;
			let distinct = values.get(element);
			if (!distinct) values.set(element, (distinct = new Set()));
			distinct.add(style);
			if (distinct.size === 6) {
				moved.push(`${element.tagName} tweened through ${style}`);
			}
		}
	}).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });

	const scan = () => {
		for (const animation of document.getAnimations?.() ?? []) {
			if (seen.has(animation)) continue;
			seen.add(animation);
			const kind = animation.constructor?.name;
			if (kind === 'CSSAnimation' || kind === 'CSSTransition') continue;
			let frames: Keyframe[];
			try {
				const { effect } = animation;
				frames = effect instanceof KeyframeEffect ? effect.getKeyframes() : [];
			} catch {
				// A cross-origin or detached effect refuses to describe itself.
				continue;
			}
			for (const frame of frames) {
				const transform = String(frame.transform ?? '');
				const hit = translate.exec(transform);
				// A transition that was gated off still resolves to translate(0px);
				// only actual displacement counts.
				if (hit && Number(hit[1]) !== 0) {
					const { effect } = animation;
					const tagName = effect instanceof KeyframeEffect ? effect.target?.tagName : undefined;
					moved.push(`${tagName ?? '?'}: ${transform}`);
					break;
				}
			}
		}
		requestAnimationFrame(scan);
	};
	requestAnimationFrame(scan);
};

/**
 * Sets the preference, proves the browser accepted it, then walks the animated
 * routes and returns every non-zero script-driven translate the page ran.
 *
 * The walk is deliberately by sidebar click rather than by `page.goto`. Svelte
 * plays no intro transition on a first render, so a spec that navigates by
 * full load measures a page where nothing was ever going to move and calls it
 * stillness. Only a client-side mount runs `transition:`.
 */
async function transformsWrittenUnder(
	page: import('@playwright/test').Page,
	preference: Preference
): Promise<string[]> {
	await page.emulateMedia({ reducedMotion: preference });
	// A reload re-runs the init script, so each pass starts from a clean record
	// with the new preference already in force for the first frame.
	await gotoApp(page, '/home');

	// The premise, checked on the page under test rather than assumed from the
	// option we passed. Without this the rest can pass vacuously.
	const applied = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
	expect(
		applied,
		`the browser did not accept the "${preference}" emulation, so every motion ` +
			`assertion below would be measuring nothing`
	).toBe(preference === 'reduce');

	for (const route of ANIMATED_ROUTES) {
		await page.locator(`nav[aria-label="Sections"] a[href="${route}"]`).click();
		await expect(page).toHaveURL(new RegExp(`${route}$`));
		// Transitions are short; give the longest one in $lib/motion (380ms) plus
		// its stagger room to finish before moving on.
		await page.waitForTimeout(900);
	}

	return page.evaluate(() => (window as unknown as { __lvMoved: string[] }).__lvMoved ?? []);
}

test.describe('reduced motion', () => {
	test('JS transitions animate for everyone else and never for a reduced-motion user', async ({
		page,
		api
	}) => {
		api.onboarding = { ...onboardingFresh };
		// Installed once, before anything navigates; both passes reuse it.
		await page.addInitScript(RECORDER);

		// Half one: the app really does animate when motion is welcome. Without
		// this the "nothing moved" half proves only that nothing was looked at.
		const whenAllowed = await transformsWrittenUnder(page, 'no-preference');
		expect(
			whenAllowed.length,
			'no transition wrote a transform even with motion allowed — the recorder is ' +
				'watching the wrong thing, so the reduced-motion half below would be vacuous'
		).toBeGreaterThan(0);

		// Half two: the guarantee.
		const whenReduced = await transformsWrittenUnder(page, 'reduce');
		expect(
			whenReduced,
			'a reduced-motion user was moved by script — a transition, a Spring or a Tween. ' +
				'None of those has a stylesheet behind it, so no media query can undo this.'
		).toEqual([]);
	});
});
