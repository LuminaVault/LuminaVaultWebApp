/**
 * "Get started with Hermie" on the web — `LuminaVaultShared/docs/guided-start.md`.
 *
 * Half of what is asserted here is about *not* rendering something, which is
 * why these are e2e rather than unit tests: the reducer already proves the
 * truth table, but nothing below this file proves that the truth table is
 * wired to the page. `visible := loaded && !allDone && !dismissed` is a
 * one-character edit away from a card that greets a five-year customer, and a
 * card that greets nobody looks exactly like a card that works.
 *
 * The rest drives real steps through the real UI. Completion is the server's
 * word, so the latch is set here by the endpoint the capture hits — `POST
 * /v1/vault/files` — and not by the spec, which is the one rule the contract
 * states twice.
 */

import { expect, gotoApp, test } from './fixtures/app';
import {
	newsTicker,
	onboardingFresh,
	onboardingState,
	PERSONAL_VAULT_ID,
	TEAM_VAULT_ID,
	teamVault,
	vaults,
	vaultUpload
} from './fixtures/payloads';

const HEADLINE = 'Get started with Hermie';

test.describe('guided start', () => {
	test('a fresh account gets the card, and the news strip stands aside', async ({ page, api }) => {
		api.onboarding = { ...onboardingFresh };
		api.override('GET /v1/news/ticker', newsTicker);

		await gotoApp(page, '/home');

		const card = page.getByRole('region', { name: HEADLINE });
		await expect(card).toBeVisible();
		await expect(card).toContainText('0 of 3');
		await expect(card.getByText('Save a memory')).toBeVisible();

		// The contract's sharing rule: one thing to do, so the strip that would
		// otherwise be here waits its turn.
		await expect(page.getByLabel('Breaking news')).toBeHidden();
	});

	test('an account that finished the loop never sees it', async ({ page, api }) => {
		// The table's default snapshot is all-latches-true.
		api.override('GET /v1/news/ticker', newsTicker);

		await gotoApp(page, '/home');

		// Assert the read happened before asserting on its absence, or a card
		// that never loads passes this test for the wrong reason.
		await expect.poll(() => api.callsTo('GET', '/v1/onboarding').length).toBeGreaterThan(0);
		await expect(page.getByRole('region', { name: HEADLINE })).toBeHidden();
		await expect(page.getByLabel('Breaking news')).toBeVisible();
	});

	test('dismissing hides the card, saves it, and gives the strip back', async ({ page, api }) => {
		api.onboarding = { ...onboardingFresh };
		api.override('GET /v1/news/ticker', newsTicker);

		await gotoApp(page, '/home');
		await expect(page.getByRole('region', { name: HEADLINE })).toBeVisible();

		await page.getByRole('button', { name: 'Dismiss getting started' }).click();

		await expect(page.getByRole('region', { name: HEADLINE })).toBeHidden();
		await expect(page.getByLabel('Breaking news')).toBeVisible();

		// Hidden optimistically, then persisted — the card must not come back on
		// the next device, and the poll re-reads this endpoint every few seconds.
		await expect.poll(() => api.callsTo('PATCH', '/v1/onboarding').length).toBe(1);
		expect(api.onboarding.guidedStartDismissedAt).not.toBeNull();
	});

	test('step one spotlights the composer and finishes on the server latch', async ({
		page,
		api
	}) => {
		api.onboarding = { ...onboardingFresh };
		// What the real server does as a side effect of the real work. Doing it
		// here rather than in the spec body is the point: the client never sets
		// this flag, it polls for it.
		api.override('POST /v1/vault/files', ({ mock }) => {
			mock.latch('firstCaptureCompleted');
			return vaultUpload;
		});

		await gotoApp(page, '/home');
		const card = page.getByRole('region', { name: HEADLINE });
		// `exact` matters: an inexact name is a substring match, and the card's
		// dismiss button is labelled "Dismiss getting started".
		await card.getByRole('button', { name: 'Start', exact: true }).first().click();

		const bubble = page.getByRole('dialog');
		await expect(bubble).toBeVisible();
		await expect(bubble).toContainText('Type anything you want to remember, then Save.');
		await expect(bubble).toContainText('Step 1 of 3');

		// The overlay is `pointer-events: none` so the control it is teaching
		// stays a control. If that ever regresses the step becomes unfinishable,
		// and this is where it shows up.
		await page.getByPlaceholder('What do you want to remember?').fill('Dentist moved to Thursday');
		await page.getByRole('button', { name: 'Save', exact: true }).click();

		await expect(card).toContainText('1 of 3');
		await expect(bubble).toBeHidden();

		// Step 2 is Sync & Learn, and it refuses to start with nothing pending.
		// A note marked `processed` would be invisible to it, so until the
		// compile latch is set the upload must leave that flag off.
		const upload = api.callsTo('POST', '/v1/vault/files')[0];
		expect(upload.search).toContain('note=true');
		expect(upload.search).not.toContain('processed');
	});

	test('one save produces one nudge', async ({ page, api }) => {
		api.onboarding = { ...onboardingFresh };

		await gotoApp(page, '/home');
		const card = page.getByRole('region', { name: HEADLINE });
		// `exact` matters: an inexact name is a substring match, and the card's
		// dismiss button is labelled "Dismiss getting started".
		await card.getByRole('button', { name: 'Start', exact: true }).first().click();
		await expect(page.getByRole('dialog')).toBeVisible();

		await page.getByPlaceholder('What do you want to remember?').fill('Dentist moved to Thursday');
		const before = api.callsTo('GET', '/v1/onboarding').length;
		const since = () => api.callsTo('GET', '/v1/onboarding').length - before;
		await page.getByRole('button', { name: 'Save', exact: true }).click();

		// Two assertions, because the two ways to get this wrong look different
		// on the wire.
		//
		// A fixed window first, since the claim is about a request that must
		// *not* happen: within 900ms of the save there is the nudge and nothing
		// else. Two nudges fired together — the refetch and the save both
		// calling `noteLocalAction()` — would read as 2 here.
		await page.waitForTimeout(900);
		expect(since(), 'a capture brings the poll forward once, not twice').toBe(1);

		// Then the schedule itself. `noteLocalAction()` re-arms one tier further
		// down the backoff every time it is called, so a *second* nudge from the
		// 1.5s post-save refetch would push the next poll from 2s out to 4s out
		// and leave this at two reads well past the deadline. Correct wiring has
		// three by now: the nudge, the refetch's plain re-read, and the poll.
		await expect
			.poll(since, { timeout: 3_000, message: 'the step kept polling on the 2s tier' })
			.toBeGreaterThanOrEqual(3);
	});

	test('Settings brings a finished card back for the session', async ({ page, api }) => {
		// Finished the loop *and* dismissed it: the two things that hide the
		// card, so nothing here passes by accident.
		api.onboarding = { ...onboardingState, guidedStartDismissedAt: '2026-02-01T00:00:00Z' };

		await gotoApp(page, '/settings/setup');
		await page.getByRole('button', { name: 'Show me around' }).click();

		await expect(page).toHaveURL(/\/home$/);
		const card = page.getByRole('region', { name: HEADLINE });
		await expect(card).toContainText('3 of 3');
		await expect(card).toContainText("That's the whole loop");

		// The dismissal is cleared on the server; the re-entry into a finished
		// wizard is not persisted anywhere, which is why a reload would hide it
		// again.
		expect(api.onboarding.guidedStartDismissedAt).toBeNull();
	});

	test('the spotlight stays on the page that teaches the step', async ({ page, api }) => {
		api.onboarding = { ...onboardingFresh };

		await gotoApp(page, '/home');
		const card = page.getByRole('region', { name: HEADLINE });
		await card.getByRole('button', { name: 'Start', exact: true }).first().click();
		await expect(page.getByRole('dialog')).toBeVisible();

		// Leaving Home the way a user does. Surviving a navigation is what the
		// layout mount is for — step 3 depends on it — but following the user
		// through one is not: the overlay stops hunting for a target it cannot
		// find and would otherwise sit here, hole-less, for five minutes.
		await page.getByRole('link', { name: 'Insights', exact: true }).click();
		await expect(page).toHaveURL(/\/insights$/);
		await expect(page.getByRole('dialog')).toBeHidden();

		await page.getByRole('link', { name: 'Home', exact: true }).click();
		await expect(page).toHaveURL(/\/home$/);

		// Nothing was skipped or closed on the way out, so it comes straight
		// back — and the card still says the step is the one running.
		await expect(page.getByRole('dialog')).toBeVisible();
		await expect(card.getByRole('button', { name: 'Showing…' })).toBeVisible();
	});

	test('switching vaults drops the step instead of counting it as progress', async ({
		page,
		api
	}) => {
		api.override('GET /v1/vaults', [...vaults, teamVault]);
		api.onboardingByVault.set(PERSONAL_VAULT_ID, { ...onboardingFresh });
		// The other vault did the whole loop months ago.
		api.onboardingByVault.set(TEAM_VAULT_ID, { ...onboardingState });

		// The sidebar's vault picker only renders once something has loaded the
		// vault list, and on a cold tab that is Teams or a window refocus. Going
		// through Teams keeps this on the app's own paths rather than
		// synthesising a focus event.
		await gotoApp(page, '/teams');
		await page.getByRole('link', { name: 'Home', exact: true }).click();
		await expect(page).toHaveURL(/\/home$/);

		const card = page.getByRole('region', { name: HEADLINE });
		await card.getByRole('button', { name: 'Start', exact: true }).first().click();
		await expect(page.getByRole('dialog')).toBeVisible();

		await page.getByLabel('Active vault').selectOption(TEAM_VAULT_ID);

		// The store is module-level so that an open step outlives the page,
		// which also means a vault switch does not reach it the way it reaches
		// every other Home view model. Unkeyed, the new vault's latches landed
		// in a reducer still holding the old vault's step: a step completing
		// "elsewhere", then the whole loop closing, celebration and all —
		// progress reported for a menu selection.
		await expect(page.getByRole('dialog')).toBeHidden();
		await expect(card).toBeHidden();
		await expect(page.getByText("That's the whole loop")).toBeHidden();
	});
});

/**
 * Reduced motion. The one part of Hermie a component test cannot reach — the
 * preference has to be emulated by the browser — and the one test here that is
 * a promise to somebody rather than a check on a mascot.
 *
 * ## What the first version of this got wrong
 *
 * It asserted the two things that were true on the happy path: that the markup
 * withheld `hermie--motion`, and that the computed animation was then `none`.
 * The second assertion was vacuous, because it only ever ran in the state where
 * the first one had already passed. Underneath, the `@media (prefers-reduced-
 * motion: reduce)` reset was losing the cascade on specificity and doing
 * nothing at all — so the mascot would have animated the moment anything put
 * that class on, and this test would have kept passing. CI failed on the markup
 * gate and was right to.
 *
 * So this now forces the worst case instead of waiting to observe it: the gate
 * is opened by hand and every state is swept. That cannot pass while the
 * stylesheet is capable of moving anything, and it does not depend on a race
 * resolving inside a retry window.
 *
 * Which state Hermie is in, and what each state looks like when motion *is*
 * allowed, are asserted much more cheaply in
 * `src/lib/components/onboarding/HermieMascot.svelte.test.ts`.
 */
test.describe('guided start with reduced motion', () => {
	test.use({ reducedMotion: 'reduce' });

	const STATES = [
		'idle',
		'thinking',
		'happy',
		'sad',
		'sleeping',
		'learning',
		'celebrating'
	] as const;

	test('the mascot cannot move, whatever the markup says', async ({ page, api }) => {
		api.onboarding = { ...onboardingFresh };

		await gotoApp(page, '/home');
		const card = page.getByRole('region', { name: HEADLINE });
		await expect(card).toBeVisible();

		const mascot = card.locator('.hermie');
		await expect(mascot).toBeVisible();

		// Guard against a vacuous pass. If the emulation ever silently stops
		// applying, everything below would pass by testing nothing.
		await expect
			.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))
			.toBe(true);

		// The guarantee. Force the gate open — which is what a hydration lag, a
		// bad `shouldReduceMotion()` read or any future refactor would do — and
		// sweep every state, the body and both decorations.
		const moving = await mascot.evaluate((wrap, states) => {
			const body = wrap.querySelector('.hermie__body') as HTMLElement;
			const previous = wrap.getAttribute('data-hermie');
			wrap.classList.add('hermie--motion');
			const offenders: string[] = [];
			for (const state of states) {
				wrap.setAttribute('data-hermie', state);
				const before = getComputedStyle(wrap, '::before');
				const after = getComputedStyle(wrap, '::after');
				if (getComputedStyle(body).animationName !== 'none') offenders.push(`${state} body`);
				if (before.animationName !== 'none') offenders.push(`${state} ::before`);
				if (after.animationName !== 'none') offenders.push(`${state} ::after`);
				// A decoration left rendered but frozen is still a "z" nobody asked
				// for, so the content has to go too.
				if (before.content !== 'none') offenders.push(`${state} ::before content`);
				if (after.content !== 'none') offenders.push(`${state} ::after content`);
			}
			wrap.classList.remove('hermie--motion');
			if (previous) wrap.setAttribute('data-hermie', previous);
			return offenders;
		}, STATES);

		expect(moving, 'a reduced-motion user can see these move once the markup gate is open').toEqual(
			[]
		);

		// The second belt, kept strict. This is also a canary well beyond Hermie:
		// if `shouldReduceMotion()` starts reporting the wrong thing, every
		// `$lib/motion` transition in the app loses its only gate, and those have
		// no stylesheet to fall back on.
		await expect(mascot).not.toHaveClass(/hermie--motion/);

		// A step still changes the state — stillness is not statelessness.
		await card.getByRole('button', { name: 'Start', exact: true }).first().click();
		await expect(mascot).toHaveAttribute('data-hermie', 'thinking');
	});
});
