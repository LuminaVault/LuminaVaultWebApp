/**
 * The Muse header's state line, driven by a real turn.
 *
 * The copy rules are unit-tested in `src/lib/chat/muse-state.test.ts`. What
 * only a browser can show is the wiring: that the header actually follows the
 * chat stream and the run feed, that the ring appears while Hermie works, and
 * that reduced motion stills the ring rather than hiding it.
 *
 * Streams are answered here with `page.route`, not through the api-mock
 * table, because the table only speaks JSON and a held stream is how a
 * mid-turn state is caught on screen: a request that is never fulfilled is a
 * turn that never gets its first token.
 *
 * Set `MUSE_SHOTS=<dir>` to also write the review screenshots.
 */
import type { Page, Route } from '@playwright/test';
import { expect, gotoApp, test } from './fixtures/app';
import { chatInbox } from './fixtures/payloads';

const SHOTS = process.env.MUSE_SHOTS;

function sse(frames: unknown[]): string {
	return frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('');
}

function fulfillSse(route: Route, frames: unknown[]): Promise<void> {
	return route.fulfill({
		status: 200,
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' },
		body: sse(frames)
	});
}

let seq = 0;
function runEvent(event: string, payload: unknown = {}) {
	seq += 1;
	return { runID: 'run-1', seq, event, payload, at: new Date(0).toISOString() };
}

/** Routes held open until the test ends, so the page stays mid-turn. */
const held: Route[] = [];

async function hold(route: Route): Promise<void> {
	held.push(route);
}

const header = (page: Page) => page.locator('header[data-muse-state]');
const status = (page: Page) => header(page).getByRole('status');

async function send(page: Page, text: string): Promise<void> {
	const composer = page.getByPlaceholder('Ask Lumina anything…');
	await composer.fill(text);
	await composer.press('Enter');
}

async function shot(page: Page, name: string): Promise<void> {
	if (!SHOTS) return;
	// Let the sent bubble finish sliding in, so the review image shows the
	// transcript as a person would see it rather than a frame of an entrance.
	await page.waitForTimeout(800);
	await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** Escalates the turn to run `run-1`, then serves `frames` on its feed and
 *  holds the reconnect, so the run stays mid-flight on its last frame. */
async function delegate(page: Page, frames: unknown[]): Promise<void> {
	await page.route('**/v1/conversations/conv-1/messages/stream', (route) =>
		fulfillSse(route, [
			{ type: 'hermes_run', payload: { runID: 'run-1', afterSeq: 0, sessionID: null } },
			{ type: 'done', payload: null }
		])
	);
	let calls = 0;
	await page.route('**/v1/hermes/runs/run-1/events**', (route) => {
		calls += 1;
		return calls === 1 ? fulfillSse(route, frames) : hold(route);
	});
}

test.describe('Muse header state', () => {
	test.beforeEach(async ({ api }) => {
		seq = 0;
		api.override('GET /v1/chat/inbox', { items: [chatInbox.items[0]] });
		api.override('GET /v1/conversations/conv-1', {
			conversation: { id: 'conv-1', title: 'conv-1', createdAt: new Date(0).toISOString() },
			messages: [{ id: 'm1', role: 'user', content: 'Earlier question' }]
		});
		api.override('GET /v1/hermes/artifacts', { artifacts: [] });
	});

	test.afterEach(async () => {
		for (const route of held.splice(0)) await route.abort().catch(() => {});
	});

	test('is Ready at rest and listening while the composer has focus', async ({ page }) => {
		await gotoApp(page, '/chat/conv-1');
		await expect(status(page)).toHaveText(/Hermie\s*Ready/);
		await expect(header(page)).toHaveAttribute('data-muse-state', 'idle');

		await page.getByPlaceholder('Ask Lumina anything…').focus();
		await expect(status(page)).toContainText('is listening');
		await expect(header(page)).toHaveAttribute('data-muse-state', 'listening');

		await page.getByPlaceholder('Ask Lumina anything…').blur();
		await expect(status(page)).toContainText('Ready');
	});

	test('thinks before the first token, with the working ring', async ({ page }) => {
		await page.route('**/v1/conversations/conv-1/messages/stream', hold);
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Plan my week');

		await expect(status(page)).toContainText('is thinking');
		await expect(page.getByText('Plan my week')).toBeVisible();
		await expect(header(page)).toHaveAttribute('data-muse-state', 'working');
		await expect(page.getByTestId('muse-ring')).toBeVisible();
		await shot(page, 'thinking');
	});

	test('celebrates a finished answer, then settles to Ready', async ({ page }) => {
		await page.route('**/v1/conversations/conv-1/messages/stream', (route) =>
			fulfillSse(route, [
				{ type: 'token', payload: 'Here is your week.' },
				{ type: 'done', payload: null }
			])
		);
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Plan my week');

		await expect(page.getByText('Here is your week.').first()).toBeVisible();
		await expect(header(page)).toHaveAttribute('data-muse-state', 'celebrating');
		await expect(page.getByTestId('muse-ring')).toHaveCount(0);
		await expect(header(page)).toHaveAttribute('data-muse-state', /idle|listening/, {
			timeout: 3_000
		});
	});

	test('names the tool a delegated run is using', async ({ page }) => {
		await delegate(page, [
			runEvent('run.started'),
			runEvent('tool.started', { tool: 'web_search', preview: 'weather lisbon' })
		]);
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Will it rain this week?');

		await expect(status(page)).toContainText('is searching the web');
		await expect(page.getByTestId('muse-ring')).toBeVisible();
		await shot(page, 'tool-label');
	});

	test('says the user can leave while a delegated run is between steps', async ({ page }) => {
		await delegate(page, [
			runEvent('run.started'),
			runEvent('tool.started', { tool: 'terminal', command: 'ls' }),
			runEvent('tool.completed', { tool: 'terminal', duration: 1.4 })
		]);
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Tidy my inbox');

		await expect(status(page)).toContainText('is still working — you can leave');
		await expect(header(page)).toHaveAttribute('data-muse-state', 'working');
		await shot(page, 'still-working');
	});

	test('hits a snag when the stream reports an error', async ({ page }) => {
		await page.route('**/v1/conversations/conv-1/messages/stream', (route) =>
			fulfillSse(route, [{ type: 'error', payload: 'The model is unavailable.' }])
		);
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Plan my week');

		await expect(status(page)).toContainText('hit a snag');
		await expect(header(page)).toHaveAttribute('data-muse-state', 'failed');
		await expect(page.getByText('The model is unavailable.')).toBeVisible();
		await expect(page.getByTestId('muse-ring')).toHaveCount(0);
		await shot(page, 'snag');
	});

	test('hits a snag when a delegated run fails', async ({ page }) => {
		await delegate(page, [
			runEvent('run.started'),
			runEvent('run.failed', { error: 'agent run failed' })
		]);
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Tidy my inbox');

		await expect(status(page)).toContainText('hit a snag');
	});

	test('spins the ring only when motion is allowed', async ({ page }) => {
		await page.route('**/v1/conversations/conv-1/messages/stream', hold);
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Plan my week');
		const ring = page.getByTestId('muse-ring');
		await expect(ring).toBeVisible();

		const arc = () =>
			ring.evaluate((el) => {
				const style = getComputedStyle(el, '::after');
				return { content: style.content, animation: style.animationName };
			});

		await page.emulateMedia({ reducedMotion: 'no-preference' });
		expect((await arc()).animation).toContain('muse-ring-spin');

		await page.emulateMedia({ reducedMotion: 'reduce' });
		// Still a ring — the static stroke — but nothing moving on it.
		await expect(ring).toBeVisible();
		const still = await arc();
		expect(still.content).toBe('none');
		expect(still.animation).toBe('none');
		expect(await ring.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('solid');
		await shot(page, 'thinking-reduced-motion');
	});
});
