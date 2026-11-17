/**
 * /brain: one graph of notes and memories across every vault.
 *
 * The canvas is not something a test can click a point on, so these specs
 * drive the page the way a keyboard or screen-reader user does: the toolbar,
 * the filter panel and the list view. The list rows' `aria-pressed` is the
 * probe for what is selected.
 *
 * The free tier allows about ten graph requests a minute, so several specs
 * count requests: a filter that can run on the graph already loaded must not
 * ask the server again.
 */

import type { Locator, Page, Route } from '@playwright/test';
import { ApiMock, withStatus } from './fixtures/api-mock';
import { brainPerfGraph } from './fixtures/brain-perf-graph';
import { expect, expectRootIsDark, gotoApp, test } from './fixtures/app';
import {
	BRAIN_KNOWLEDGE_CLOUDFLARE,
	BRAIN_KNOWLEDGE_HERMES,
	BRAIN_TEAM_VAULT_ID,
	brainCounts,
	brainExplanation,
	brainGraphEmpty,
	brainGraphFor,
	brainGraphTruncated,
	brainItemID,
	memories,
	PERSONAL_VAULT_ID
} from './fixtures/payloads';

const GRAPH_PATH = '/v1/brain/graph';
/** The view model's debounce is 400 ms; this leaves room for it to fire. */
const AFTER_DEBOUNCE_MS = 1_200;

function countGraphRequests(page: Page): { urls: URL[] } {
	const seen = { urls: [] as URL[] };
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.pathname === GRAPH_PATH && request.method() === 'GET') seen.urls.push(url);
	});
	return seen;
}

function counts(page: Page) {
	return page.getByTestId('brain-counts');
}

function plural(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function countsText(notes: number, links: number): string {
	const items = notes === 1 ? '1 note or memory' : `${notes} notes and memories`;
	return `${items} · ${plural(links, 'connection')}`;
}

async function openBrain(page: Page, path = '/brain'): Promise<void> {
	await gotoApp(page, path);
	await expect(page.getByTestId('brain-canvas')).toBeVisible();
}

async function openFilters(page: Page): Promise<void> {
	await page.getByRole('button', { name: /^Filters/ }).click();
	await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
}

function listRegion(page: Page) {
	return page.getByRole('region', { name: 'Notes and memories' });
}

/** The list element itself, found even while it is closed (and so inert). */
function listElement(page: Page) {
	return page.locator('#brain-list');
}

function row(page: Page, label: string) {
	return listRegion(page).getByRole('button').filter({ hasText: label });
}

function tray(page: Page) {
	return page.getByRole('region', { name: 'Selection' });
}

function chips(page: Page) {
	return tray(page).getByRole('list', { name: 'Selected' }).getByRole('listitem');
}

function trayAction(page: Page, name: string) {
	return tray(page).getByRole('button', { name, exact: true });
}

async function openList(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'List', exact: true }).click();
}

/**
 * The 3D view needs WebGL 2. A browser without it (a CI runner with no GPU
 * path) skips the 3D specs instead of failing them; the no-WebGL fallback
 * spec stubs WebGL away itself and always runs.
 */
async function needsWebGL2(page: Page): Promise<void> {
	const ok = await page.evaluate(() => {
		try {
			return document.createElement('canvas').getContext('webgl2') !== null;
		} catch {
			return false;
		}
	});
	test.skip(!ok, 'No WebGL 2 in this browser: the 3D view cannot be drawn here');
}

/**
 * A string only three.js's WebGLRenderer carries, so a spec can tell from the
 * scripts the page fetched whether three came down (chunk names are hashes).
 */
const THREE_SIGNATURE = 'Error creating WebGL context';

/** Everything over the canvas hidden, so a screenshot shows the renderer alone. */
const CANVAS_ONLY =
	'.brain-stage > :not([data-testid="brain-canvas"]) { visibility: hidden !important; }';

async function switchView(page: Page, name: '2D' | '3D'): Promise<void> {
	await page.getByRole('group', { name: 'View' }).getByRole('button', { name }).click();
}

/** Which renderer owns the canvas: the 2D graph or the WebGL constellation. */
function canvasKind(page: Page): Promise<'2d' | 'webgl' | null> {
	return page.evaluate(() => {
		const canvases = document.querySelectorAll('[data-testid="brain-canvas"] canvas');
		if (canvases.length !== 1) return null;
		return (canvases[0] as HTMLCanvasElement).getContext('2d') ? '2d' : 'webgl';
	});
}

/** Frames the renderer on screen has drawn; each renderer counts from its own start. */
async function draws(page: Page): Promise<number> {
	return Number((await page.getByTestId('brain-canvas').getAttribute('data-draws')) ?? 0);
}

/** Picks a point through search; Shift adds it to the selection. */
async function pickFromSearch(page: Page, query: string, kind: string, add = false) {
	const search = page.getByRole('combobox', { name: 'Search notes and memories' });
	await search.fill(query);
	const option = page.getByRole('listbox').getByRole('option').filter({ hasText: kind });
	await option.first().click({ modifiers: add ? ['Shift'] : [] });
}

function reasoningPanel(page: Page) {
	return page.getByRole('complementary', { name: 'Ask your graph' });
}

function fulfillReasoning(route: Route, answer: string): Promise<void> {
	const response = {
		answer: '',
		paths: [],
		evidence: [
			{
				id: '66666666-6666-4666-8666-000000000001',
				memoryID: brainItemID(4).toLowerCase(),
				quote: 'The retro named the cutover as the risk.'
			}
		],
		confidence: 0.7,
		caveats: [],
		suggestions: []
	};
	const frames = [
		{ type: 'context', response },
		...answer
			.split(' ')
			.map((word, i) => ({ type: 'token', message: i === 0 ? word : ` ${word}` })),
		{ type: 'done' }
	];
	return route.fulfill({
		status: 200,
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' },
		body: frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')
	});
}

test.describe('/brain', () => {
	test('shows note and link counts matching the graph, from one request', async ({ page }) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await expect(page.getByTestId('brain-truncated')).toHaveCount(0);
		// The page must not ask twice for the same graph on its way in.
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(1);
	});

	test('a list row selects its point, and Escape clears the selection', async ({ page }) => {
		await openBrain(page);
		await page.getByRole('button', { name: 'List', exact: true }).click();
		const first = row(page, 'Migration write-up');
		await expect(first).toHaveAttribute('aria-pressed', 'false');

		await first.click();
		await expect(first).toHaveAttribute('aria-pressed', 'true');
		await expect(listRegion(page).locator('[aria-pressed="true"]')).toHaveCount(1);

		// Shift+Enter adds to the selection instead of replacing it.
		const second = row(page, 'Hermes introspection');
		await second.focus();
		await page.keyboard.press('Shift+Enter');
		await expect(second).toHaveAttribute('aria-pressed', 'true');
		await expect(first).toHaveAttribute('aria-pressed', 'true');

		await page.keyboard.press('Escape');
		await expect(listRegion(page).locator('[aria-pressed="true"]')).toHaveCount(0);
	});

	test('turning Tags off filters in place and asks the server for nothing', async ({ page }) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const before = seen.urls.length;

		await openFilters(page);
		const tags = page.getByRole('switch', { name: 'Tags' });
		await expect(tags).toBeChecked();
		await tags.click();
		await expect(tags).not.toBeChecked();

		await expect(counts(page)).toHaveText(
			countsText(brainCounts.notes, brainCounts.links - brainCounts.tagLinks)
		);
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before);
		// The Filters button counts the one setting that is not the default.
		await page.keyboard.press('Escape');
		await expect(page.getByRole('button', { name: /^Filters/ })).toContainText('1');
	});

	test('turning a vault off refetches once, narrowed by vaults=', async ({ page }) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const before = seen.urls.length;

		await openFilters(page);
		const acme = page.getByRole('button', { name: 'Acme', exact: true });
		await expect(acme).toHaveAttribute('aria-pressed', 'true');
		await acme.click();
		await expect(acme).toHaveAttribute('aria-pressed', 'false');

		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before + 1);
		const last = seen.urls[seen.urls.length - 1];
		expect(last.searchParams.get('vaults')).toBe('22222222-2222-4222-8222-222222222222');
		await expect(page).toHaveURL(/vaults=/);

		// The last vault cannot be turned off.
		await expect(page.getByRole('button', { name: 'Personal', exact: true })).toBeDisabled();
	});

	test('turning Similar on refetches once with similar, then filters in place', async ({
		page
	}) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const before = seen.urls.length;

		await openFilters(page);
		const similar = page.getByRole('switch', { name: 'Similar' });
		await expect(similar).not.toBeChecked();
		await similar.click();

		await expect(counts(page)).toHaveText(
			countsText(brainCounts.notes, brainCounts.links + brainCounts.similarLinks)
		);
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before + 1);
		const links = seen.urls[seen.urls.length - 1].searchParams.get('links') ?? '';
		expect(links.split(',')).toContain('similar');

		// Off and on again: the similar edges are already here.
		await similar.click();
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await similar.click();
		await expect(counts(page)).toHaveText(
			countsText(brainCounts.notes, brainCounts.links + brainCounts.similarLinks)
		);
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before + 1);
	});

	test('search lists matching labels and Enter selects the first', async ({ page }) => {
		await openBrain(page);
		await page.keyboard.press('/');
		const search = page.getByRole('combobox', { name: 'Search notes and memories' });
		await expect(search).toBeFocused();
		await search.fill('migration');

		const options = page.getByRole('listbox').getByRole('option');
		await expect(options.first()).toHaveText(/Migration write-up/);
		await expect(page.getByRole('listbox')).toContainText('Migration rollback plan');
		await expect(page.getByRole('listbox')).not.toContainText('Hermes introspection');

		await search.press('Enter');
		await expect(page.getByRole('listbox')).toHaveCount(0);

		await page.getByRole('button', { name: 'List', exact: true }).click();
		await expect(row(page, 'Migration write-up')).toHaveAttribute('aria-pressed', 'true');
		await expect(listRegion(page).locator('[aria-pressed="true"]')).toHaveCount(1);
	});

	test('a 429 on refetch keeps the graph and says so once', async ({ page, api }) => {
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));

		api.override(`GET ${GRAPH_PATH}`, withStatus(429, {}));
		await openFilters(page);
		await page.getByRole('button', { name: 'Acme', exact: true }).click();
		await page.keyboard.press('Escape');
		// The chip filters in place at once; the refetch behind it is refused.
		await expect(counts(page)).not.toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const narrowed = await counts(page).textContent();

		await expect(
			page.getByText('Too many refreshes. Showing the graph you already have.')
		).toHaveCount(1);
		await expect(counts(page)).toHaveText(narrowed ?? '');
		await expect(page.getByTestId('brain-canvas')).toBeVisible();
	});

	test('a focus the server does not know offers the full graph', async ({ page, api }) => {
		api.override(`GET ${GRAPH_PATH}`, ({ url }: { url: URL }) =>
			url.searchParams.has('focus') ? withStatus(404, { error: 'not found' }) : brainGraphFor(url)
		);
		await gotoApp(page, '/brain?focus=AAAAAAAA-0000-4000-8000-999999999999');

		await expect(page.getByTestId('brain-state')).toContainText('That is no longer in your graph');
		await expect(page.getByTestId('brain-status')).toHaveText('That is no longer in your graph');
		await expect(page.getByTestId('brain-state')).toContainText('It may have been deleted.');
		await expect(page.getByRole('button', { name: 'Show full graph' })).toBeFocused();
		await page.getByRole('button', { name: 'Show full graph' }).click();

		await expect(page).not.toHaveURL(/focus=/);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
	});

	test('an empty graph shows the empty state with a way to capture', async ({ page, api }) => {
		api.override(`GET ${GRAPH_PATH}`, brainGraphEmpty);
		await gotoApp(page, '/brain');

		await expect(page.getByTestId('brain-state')).toContainText('Nothing to map yet');
		await expect(page.getByTestId('brain-status')).toHaveText('Nothing to map yet');
		const capture = page.getByRole('link', { name: /capture/i });
		await expect(capture).toBeVisible();
		await expect(capture).toHaveAttribute('href', '/home');
	});

	test('switching theme recolours the canvas without a reload', async ({ page, baseURL }) => {
		// Settled at once, so the only thing that can change the pixels is the theme.
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await expectRootIsDark(page, true);

		const canvas = page.getByTestId('brain-canvas').locator('canvas');
		const snapshot = () => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
		const drawCount = () => page.getByTestId('brain-canvas').getAttribute('data-draws');

		// Wait for a still picture.
		await expect
			.poll(async () => {
				const first = await snapshot();
				const second = await snapshot();
				return first === second;
			})
			.toBe(true);
		const dark = await snapshot();
		const drawsBefore = Number(await drawCount());
		await page.waitForTimeout(500);
		expect(await snapshot(), 'the canvas changed with nothing changing').toBe(dark);

		// Flip the theme from the Appearance control in a second tab: mode-watcher
		// syncs through localStorage, so this tab restyles without navigating.
		const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
		const other = await page.context().newPage();
		await new ApiMock(origin).install(other);
		await gotoApp(other, '/settings/appearance');
		await other.getByRole('button', { name: 'Light', exact: true }).click();
		await expectRootIsDark(page, false);

		await expect.poll(async () => Number(await drawCount())).toBeGreaterThan(drawsBefore);
		await expect.poll(snapshot).not.toBe(dark);
		await expect(page).toHaveURL(/\/brain$/);
		await other.close();
	});
	test('the first load says it is mapping, then shows the graph', async ({ page }) => {
		let release!: () => void;
		const gate = new Promise<void>((r) => {
			release = r;
		});
		await page.route(`**${GRAPH_PATH}*`, async (route) => {
			await gate;
			await route.fallback();
		});
		await gotoApp(page, '/brain');
		await expect(page.getByTestId('brain-state')).toHaveText('Mapping your notes…');
		await expect(page.getByTestId('brain-status')).toHaveText('Mapping your notes…');
		release();
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await expect(page.getByTestId('brain-state')).toHaveCount(0);
		await expect(page.getByTestId('brain-status')).toHaveText('');
	});

	test('with reduced motion a large fresh graph says it is mapping until it is drawn', async ({
		page,
		api
	}) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const big = brainPerfGraph();
		api.override(`GET ${GRAPH_PATH}`, () => big);
		await gotoApp(page, '/brain');
		const note = page.getByTestId('brain-settling');
		// 1,000 notes take a second or more to settle out of sight.
		await expect(note).toBeVisible();
		await expect(note).toHaveText('Mapping your notes…');
		await expect(note).toBeHidden({ timeout: 15_000 });
		await expect(page.getByTestId('brain-canvas')).not.toHaveAttribute('data-settling');
	});

	test('a refetch shows a thin progress bar and keeps the graph', async ({ page }) => {
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));

		let release!: () => void;
		const gate = new Promise<void>((r) => {
			release = r;
		});
		await page.route(`**${GRAPH_PATH}*`, async (route) => {
			await gate;
			await route.fallback();
		});
		await openFilters(page);
		await page.getByRole('switch', { name: 'Similar' }).click();
		await page.keyboard.press('Escape');

		const bar = page.getByRole('progressbar', { name: 'Refreshing the graph' });
		await expect(bar).toBeVisible();
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		release();
		await expect(bar).toHaveCount(0);
		await expect(counts(page)).toHaveText(
			countsText(brainCounts.notes, brainCounts.links + brainCounts.similarLinks)
		);
	});

	test('a failed first load offers Retry, and Retry loads the graph', async ({ page, api }) => {
		api.override(`GET ${GRAPH_PATH}`, withStatus(500, {}));
		await gotoApp(page, '/brain');
		await expect(page.getByRole('alert')).toContainText('The graph did not load');

		api.override(`GET ${GRAPH_PATH}`, ({ url }: { url: URL }) => brainGraphFor(url));
		await page.getByRole('button', { name: 'Retry' }).click();
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
	});

	test('a failed refetch keeps the graph and says it could not refresh', async ({ page, api }) => {
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));

		api.override(`GET ${GRAPH_PATH}`, withStatus(500, {}));
		await openFilters(page);
		await page.getByRole('button', { name: 'Acme', exact: true }).click();
		await page.keyboard.press('Escape');
		await expect(counts(page)).not.toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const narrowed = await counts(page).textContent();

		await expect(page.getByText('Could not refresh the graph.')).toBeVisible();
		await expect(counts(page)).toHaveText(narrowed ?? '');
		await expect(page.getByText('The graph did not load')).toHaveCount(0);
	});

	test('a selected note that a filter hides leaves the selection', async ({ page }) => {
		await openBrain(page);
		await page.getByRole('button', { name: 'List', exact: true }).click();
		await row(page, 'Loose thought').click();
		await expect(row(page, 'Loose thought')).toHaveAttribute('aria-pressed', 'true');

		await openFilters(page);
		await page.getByRole('switch', { name: 'Show unlinked notes' }).click();
		await page.getByRole('switch', { name: 'Show unlinked notes' }).click();
		await page.keyboard.press('Escape');

		await expect(row(page, 'Loose thought')).toHaveAttribute('aria-pressed', 'false');
	});

	test('Escape closes the filter panel before it clears the selection', async ({ page }) => {
		await openBrain(page);
		await page.getByRole('button', { name: 'List', exact: true }).click();
		await row(page, 'Migration write-up').click();

		await openFilters(page);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveCount(0);
		await expect(row(page, 'Migration write-up')).toHaveAttribute('aria-pressed', 'true');

		await row(page, 'Migration write-up').focus();
		await page.keyboard.press('Escape');
		await expect(row(page, 'Migration write-up')).toHaveAttribute('aria-pressed', 'false');
	});
	test('a failed Similar request turns the switch back off and asks nothing more', async ({
		page,
		api
	}) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const before = seen.urls.length;

		api.override(`GET ${GRAPH_PATH}`, withStatus(429, {}));
		await openFilters(page);
		const similar = page.getByRole('switch', { name: 'Similar' });
		await similar.click();
		await expect(similar).toBeChecked();

		await expect(
			page.getByText('Could not load similar notes. Try again in a minute.')
		).toHaveCount(1);
		await expect(similar).not.toBeChecked();
		await expect(
			page.getByText('Too many refreshes. Showing the graph you already have.')
		).toHaveCount(0);
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before + 1);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
	});

	test('closing the list returns focus to the List button', async ({ page }) => {
		await openBrain(page);
		const listButton = page.getByRole('button', { name: 'List', exact: true });
		const region = listRegion(page);
		const width = () => listElement(page).evaluate((el) => el.getBoundingClientRect().width);

		// Escape from a row with nothing selected.
		await listButton.click();
		await row(page, 'Migration write-up').focus();
		await page.keyboard.press('Escape');
		await expect(listButton).toBeFocused();
		await expect(listButton).toHaveAttribute('aria-expanded', 'false');
		await expect.poll(width).toBeLessThanOrEqual(1);

		// The Close button.
		await listButton.click();
		await region.getByRole('button', { name: 'Close list' }).click();
		await expect(listButton).toBeFocused();
		await expect.poll(width).toBeLessThanOrEqual(1);

		// "Skip to list" opens it and lands on the first row; Escape hides it again.
		await page.getByRole('link', { name: 'Skip to list' }).focus();
		await page.keyboard.press('Enter');
		await expect(row(page, 'Migration rollback plan')).toBeFocused();
		await expect(listButton).toHaveAttribute('aria-expanded', 'true');
		expect(await width()).toBeGreaterThan(1);
		await page.keyboard.press('Escape');
		await expect(listButton).toBeFocused();
		await expect.poll(width).toBeLessThanOrEqual(1);
	});

	test('switching 2D and 3D asks for no graph and keeps the URL and the history', async ({
		page
	}) => {
		await needsWebGL2(page);
		const seen = countGraphRequests(page);
		await openBrain(page, `/brain?vaults=${PERSONAL_VAULT_ID}`);
		await expect(counts(page)).toBeVisible();
		const notes = await counts(page).textContent();
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		const before = seen.urls.length;
		const history = await page.evaluate(() => history.length);

		await switchView(page, '3D');
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		await expect(page).toHaveURL(/view=3d/);
		await expect(page).toHaveURL(new RegExp(`vaults=${PERSONAL_VAULT_ID}`));
		await expect(counts(page)).toHaveText(notes ?? '');

		await switchView(page, '2D');
		await expect.poll(() => canvasKind(page)).toBe('2d');
		await expect(page).not.toHaveURL(/view=/);
		await expect(page).toHaveURL(new RegExp(`vaults=${PERSONAL_VAULT_ID}`));

		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before);
		expect(await page.evaluate(() => history.length)).toBe(history);
	});

	test('the 2D view downloads no three.js until 3D is picked', async ({ page }) => {
		await needsWebGL2(page);
		const urls: string[] = [];
		const bodies: Promise<string>[] = [];
		page.on('request', (request) => urls.push(request.url()));
		page.on('response', (response) => {
			if (new URL(response.url()).pathname.endsWith('.js')) {
				bodies.push(response.text().catch(() => ''));
			}
		});
		const hasThree = async () =>
			(await Promise.all(bodies)).some((body) => body.includes(THREE_SIGNATURE));

		await openBrain(page, '/brain?view=2d');
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(urls.filter((u) => /three|render-3d/.test(u))).toEqual([]);
		expect(await hasThree()).toBe(false);

		// The control: picking 3D is what brings it in.
		await switchView(page, '3D');
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		await expect.poll(hasThree).toBe(true);
	});

	test('a selection made in 2D survives 3D and the way back', async ({ page }) => {
		await needsWebGL2(page);
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await expect(chips(page)).toHaveCount(1);
		await expect.poll(() => canvasKind(page)).toBe('2d');

		await switchView(page, '3D');
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		await expect(page.getByTestId('brain-canvas').locator('canvas')).toHaveCount(1);
		const view = page.getByRole('group', { name: 'View' });
		await expect(view.getByRole('button', { name: '3D' })).toHaveAttribute('aria-pressed', 'true');
		await expect(page.getByTestId('brain-status')).toHaveText('Showing the 3D constellation');
		await expect(row(page, 'Migration write-up')).toHaveAttribute('aria-pressed', 'true');
		await expect(chips(page)).toHaveCount(1);
		await expect(chips(page)).toContainText('Migration write-up');

		await switchView(page, '2D');
		await expect.poll(() => canvasKind(page)).toBe('2d');
		await expect(page.getByTestId('brain-canvas').locator('canvas')).toHaveCount(1);
		await expect(page.getByTestId('brain-status')).toHaveText('Showing the 2D graph');
		await expect(row(page, 'Migration write-up')).toHaveAttribute('aria-pressed', 'true');
		await expect(chips(page)).toHaveCount(1);
		// A selection change says the count again.
		await row(page, 'Hermes introspection').focus();
		await page.keyboard.press('Shift+Enter');
		await expect(page.getByTestId('brain-status')).toHaveText('2 selected');
	});

	test('2D stays while 3D loads, and going back to 2D drops the late 3D', async ({ page }) => {
		await needsWebGL2(page);
		let release!: () => void;
		const gate = new Promise<void>((r) => {
			release = r;
		});
		await page.route('**/_app/immutable/**/*.js', async (route) => {
			const response = await route.fetch();
			const body = await response.text();
			if (body.includes(THREE_SIGNATURE)) await gate;
			return route.fulfill({ response, body });
		});
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));

		await switchView(page, '3D');
		const bar = page.getByRole('progressbar', { name: 'Loading the 3D view' });
		await expect(bar).toBeVisible();
		expect(await canvasKind(page)).toBe('2d');

		await switchView(page, '2D');
		await expect(bar).toHaveCount(0);
		release();
		await page.waitForTimeout(1_000);
		expect(await canvasKind(page)).toBe('2d');
		await expect(page).not.toHaveURL(/view=/);
		await expect(page.getByText('The 3D view is not available on this device.')).toHaveCount(0);

		// The code is here now; picking 3D again uses it.
		await switchView(page, '3D');
		await expect.poll(() => canvasKind(page)).toBe('webgl');
	});

	test('a filter change while 3D loads does not start the load again', async ({ page }) => {
		await needsWebGL2(page);
		// Each load asks for WebGL 2 on a canvas of its own before importing;
		// the renderer's canvas is in the page, so detached asks count loads.
		await page.addInitScript(() => {
			const w = window as unknown as { __webglProbes: number };
			w.__webglProbes = 0;
			// oxlint-disable-next-line typescript/unbound-method -- kept to be called with the canvas as `this` by the wrapper below
			const original = HTMLCanvasElement.prototype.getContext;
			HTMLCanvasElement.prototype.getContext = function (
				this: HTMLCanvasElement,
				...args: Parameters<typeof original>
			) {
				if (args[0] === 'webgl2' && !this.isConnected) w.__webglProbes++;
				return original.apply(this, args);
			} as typeof original;
		});
		let release!: () => void;
		const gate = new Promise<void>((r) => {
			release = r;
		});
		let chunkRequests = 0;
		await page.route('**/_app/immutable/**/*.js', async (route) => {
			const response = await route.fetch();
			const body = await response.text();
			if (body.includes(THREE_SIGNATURE)) {
				chunkRequests++;
				await gate;
			}
			return route.fulfill({ response, body });
		});
		const probes = () =>
			page.evaluate(() => (window as unknown as { __webglProbes: number }).__webglProbes);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));

		await switchView(page, '3D');
		await expect(page.getByRole('progressbar', { name: 'Loading the 3D view' })).toBeVisible();
		await expect.poll(probes).toBe(1);

		await openFilters(page);
		await page.getByRole('button', { name: 'Acme', exact: true }).click();
		await expect(page).toHaveURL(/vaults=/);
		await page.keyboard.press('Escape');
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(await probes()).toBe(1);

		// Not counted from here on: the renderer may take its own context on a
		// canvas it has not attached yet.
		release();
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		expect(chunkRequests).toBe(1);
	});

	test('without WebGL a 3D link shows 2D, says so once and fetches no three.js', async ({
		page
	}) => {
		await page.addInitScript(() => {
			// oxlint-disable-next-line typescript/unbound-method -- kept to be called with the canvas as `this` by the wrapper below
			const original = HTMLCanvasElement.prototype.getContext;
			HTMLCanvasElement.prototype.getContext = function (
				this: HTMLCanvasElement,
				...args: Parameters<typeof original>
			) {
				if (args[0] === 'webgl2' || args[0] === 'webgl') return null;
				return original.apply(this, args);
			} as typeof original;
		});
		const bodies: Promise<string>[] = [];
		page.on('response', (response) => {
			if (new URL(response.url()).pathname.endsWith('.js')) {
				bodies.push(response.text().catch(() => ''));
			}
		});

		await openBrain(page, '/brain?view=3d');
		const notice = page.getByText('The 3D view is not available on this device.');
		await expect(notice).toHaveCount(1);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await expect.poll(() => canvasKind(page)).toBe('2d');
		await expect.poll(() => draws(page)).toBeGreaterThan(0);
		await expect(page).not.toHaveURL(/view=3d/);
		const view = page.getByRole('group', { name: 'View' });
		await expect(view.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true');

		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		await expect(notice).toHaveCount(1);
		const texts = await Promise.all(bodies);
		expect(texts.some((body) => body.includes(THREE_SIGNATURE))).toBe(false);
	});

	test('a deep link to 3D opens the constellation', async ({ page }) => {
		await needsWebGL2(page);
		await openBrain(page, '/brain?view=3d');
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		const view = page.getByRole('group', { name: 'View' });
		await expect(view.getByRole('button', { name: '3D' })).toHaveAttribute('aria-pressed', 'true');
		await expect.poll(() => draws(page)).toBeGreaterThan(0);
	});

	test('a 3D view that cannot load leaves the 2D graph and says so once', async ({ page }) => {
		await page.route('**/_app/immutable/**/*.js', async (route) => {
			const response = await route.fetch();
			const body = await response.text();
			if (body.includes(THREE_SIGNATURE)) return route.abort('failed');
			return route.fulfill({ response, body });
		});
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));

		await switchView(page, '3D');
		const notice = page.getByText('The 3D view is not available on this device.');
		await expect(notice).toHaveCount(1);
		await expect(page).not.toHaveURL(/view=3d/);
		const view = page.getByRole('group', { name: 'View' });
		await expect(view.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true');
		expect(await canvasKind(page)).toBe('2d');
		await page.waitForTimeout(500);
		await expect(notice).toHaveCount(1);
		await expect(page.getByRole('progressbar')).toHaveCount(0);
	});

	test('switching theme in 3D recolours the constellation', async ({ page, baseURL }) => {
		await needsWebGL2(page);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openBrain(page, '/brain?view=3d');
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		await expectRootIsDark(page, true);

		// A WebGL canvas without preserveDrawingBuffer reads back blank, so this
		// compares what is on screen, with everything over the canvas hidden.
		const canvas = page.getByTestId('brain-canvas').locator('canvas');
		const shot = () => canvas.screenshot({ style: CANVAS_ONLY, animations: 'disabled' });
		await expect.poll(async () => (await shot()).equals(await shot())).toBe(true);
		const dark = await shot();
		const drawsBefore = await draws(page);

		const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
		const other = await page.context().newPage();
		await new ApiMock(origin).install(other);
		await gotoApp(other, '/settings/appearance');
		await other.getByRole('button', { name: 'Light', exact: true }).click();
		await expectRootIsDark(page, false);

		await expect.poll(() => draws(page)).toBeGreaterThan(drawsBefore);
		await expect.poll(async () => (await shot()).equals(dark)).toBe(false);
		await expect(page).toHaveURL(/view=3d/);
		await other.close();
	});

	test('3D draws nothing while idle with a point selected', async ({ page }) => {
		await needsWebGL2(page);
		await openBrain(page, '/brain?view=3d');
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		await openList(page);
		await row(page, 'Migration write-up').click();
		await expect(chips(page)).toHaveCount(1);

		await page.waitForTimeout(3_000);
		const before = await draws(page);
		await page.waitForTimeout(2_000);
		expect(await draws(page)).toBe(before);
	});

	test('page keys stay out of the way outside the page', async ({ page }) => {
		await openBrain(page);
		const search = page.getByRole('combobox', { name: 'Search notes and memories' });
		await page.locator('nav[aria-label="Sections"] a[href="/memories"]').focus();
		await page.keyboard.press('/');
		await expect(search).not.toBeFocused();
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await page.keyboard.press('/');
		await expect(search).toBeFocused();
	});

	test('selecting two rows shows two chips and enables Explain connection', async ({ page }) => {
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await expect(tray(page)).toBeVisible();
		await expect(chips(page)).toHaveCount(1);
		await expect(trayAction(page, 'Explain connection')).toHaveAttribute('aria-disabled', 'true');
		await expect(trayAction(page, 'Explain connection')).toHaveAccessibleDescription(
			'Select exactly two to explain a connection'
		);

		await row(page, 'Hermes introspection').focus();
		await page.keyboard.press('Shift+Enter');
		await expect(chips(page)).toHaveCount(2);
		await expect(chips(page).nth(0)).toContainText('Migration write-up');
		await expect(chips(page).nth(1)).toContainText('Hermes introspection');
		await expect(trayAction(page, 'Explain connection')).not.toHaveAttribute(
			'aria-disabled',
			'true'
		);
		// Every action stays on screen; the ones that do not apply say why.
		await expect(trayAction(page, 'Open')).toHaveAttribute('aria-disabled', 'true');
		await expect(trayAction(page, 'Ask')).not.toHaveAttribute('aria-disabled', 'true');
		await expect(page.getByTestId('brain-status')).toHaveText('2 selected');
	});

	test('a chip’s remove button drops only that one, and Clear empties the tray', async ({
		page
	}) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const before = seen.urls.length;
		await openList(page);
		await row(page, 'Migration write-up').click();
		for (const label of ['Hermes introspection', 'Schema review']) {
			await row(page, label).focus();
			await page.keyboard.press('Shift+Enter');
		}
		await expect(chips(page)).toHaveCount(3);

		await tray(page).getByRole('button', { name: 'Remove Hermes introspection (Memory)' }).click();
		await expect(chips(page)).toHaveCount(2);
		await expect(tray(page)).not.toContainText('Hermes introspection');
		await expect(row(page, 'Hermes introspection')).toHaveAttribute('aria-pressed', 'false');
		await expect(row(page, 'Migration write-up')).toHaveAttribute('aria-pressed', 'true');
		await expect(row(page, 'Schema review')).toHaveAttribute('aria-pressed', 'true');
		// Focus moves to the chip that took its place instead of falling to <body>.
		await expect(
			tray(page).getByRole('button', { name: 'Remove Schema review (Note)' })
		).toBeFocused();

		await tray(page).getByRole('button', { name: 'Clear', exact: true }).click();
		await expect(tray(page)).toHaveCount(0);
		// The tray took focus with it, so focus goes back to the open list.
		await expect(row(page, 'Migration rollback plan')).toBeFocused();
		await expect(listRegion(page).locator('[aria-pressed="true"]')).toHaveCount(0);
		await expect(page.getByTestId('brain-status')).toHaveText('');
		// Selecting, removing and clearing never ask the server for the graph.
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before);
	});

	test('Focus puts the point in the URL and asks once, without authors', async ({ page }) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const before = seen.urls.length;
		await openList(page);
		await row(page, 'Migration write-up').click();
		await trayAction(page, 'Focus').click();

		await expect(page).toHaveURL(new RegExp(`focus=${brainItemID(1)}`));
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(before + 1);
		const last = seen.urls[seen.urls.length - 1];
		expect(last.searchParams.get('focus')).toBe(brainItemID(1));
		expect((last.searchParams.get('links') ?? '').split(',')).not.toContain('author');

		// A history push: Back is the full graph again.
		await page.goBack();
		await expect(page).not.toHaveURL(/focus=/);
	});

	test('a selected point that a filter hides leaves the tray', async ({ page }) => {
		await openBrain(page);
		await openList(page);
		await row(page, 'Loose thought').click();
		await expect(chips(page)).toHaveCount(1);
		await expect(chips(page)).toContainText('Loose thought');

		await openFilters(page);
		await page.getByRole('switch', { name: 'Show unlinked notes' }).click();
		await page.keyboard.press('Escape');

		await expect(tray(page)).toHaveCount(0);
	});

	test('Select group on a hub selects its members', async ({ page }) => {
		await openBrain(page);
		await pickFromSearch(page, 'migration', 'Tag');
		await expect(chips(page)).toHaveCount(1);
		await expect(chips(page)).toContainText('migration');
		await expect(trayAction(page, 'Open')).toHaveAttribute('aria-disabled', 'true');

		await trayAction(page, 'Select group').click();
		await expect(chips(page)).toHaveCount(4);
		await expect(chips(page).filter({ hasText: /^\s*migration\s*\(Tag\)\s*$/ })).toHaveCount(0);
		for (const label of ['Migration write-up', 'Migration rollback plan', 'Migration retro']) {
			await expect(tray(page)).toContainText(label);
		}
	});

	test('Explain connection on two entity hubs explains them in the active vault', async ({
		page,
		api
	}) => {
		await openBrain(page);
		await pickFromSearch(page, 'Hermes', 'Mention');
		await pickFromSearch(page, 'Cloudflare', 'Mention', true);
		await expect(chips(page)).toHaveCount(2);

		await trayAction(page, 'Explain connection').click();
		const panel = reasoningPanel(page);
		await expect(panel).toBeVisible();
		await expect(panel).toContainText(brainExplanation.explanation);
		// It says which two it explains.
		await expect(panel).toContainText('Hermes and Cloudflare');
		const explain = api.calls.filter(
			(c) => c.method === 'POST' && c.path === '/v1/knowledge/connections/explain'
		);
		expect(explain).toHaveLength(1);
		expect(explain[0].body).toMatchObject({
			fromNodeID: BRAIN_KNOWLEDGE_HERMES,
			toNodeID: BRAIN_KNOWLEDGE_CLOUDFLARE,
			maxDepth: 4
		});

		// The filter panel and the reasoning panel never share the screen.
		await openFilters(page);
		await expect(panel).toHaveCount(0);
	});

	test('Ask prefills the question and sends it only on the button', async ({ page }) => {
		let streams = 0;
		await page.route('**/v1/knowledge/reason/stream', (route) => {
			streams++;
			return fulfillReasoning(route, 'The cutover links both notes.');
		});
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await row(page, 'Database cutover checklist').focus();
		await page.keyboard.press('Shift+Enter');

		await trayAction(page, 'Ask').click();
		const panel = reasoningPanel(page);
		const question = panel.getByRole('textbox', { name: 'Question' });
		await expect(question).toHaveValue(
			'What connects Migration write-up, Database cutover checklist?'
		);
		await expect(question).toBeFocused();
		await page.waitForTimeout(500);
		expect(streams).toBe(0);

		await panel.getByRole('button', { name: 'Ask', exact: true }).click();
		await expect(panel).toContainText('The cutover links both notes.');
		expect(streams).toBe(1);
		// Still said with an answer on show, naming the vault.
		await expect(panel).toContainText('Answers draw on the knowledge in Personal.');
		const evidence = panel.getByRole('link', { name: /cutover as the risk/ });
		await expect(evidence).toHaveAttribute(
			'href',
			`/memories?memory=${brainItemID(4).toLowerCase()}`
		);

		await panel.getByRole('button', { name: 'Close' }).click();
		await expect(panel).toHaveCount(0);
		await expect(trayAction(page, 'Ask')).toBeFocused();
	});

	test('Open on a memory shows its body and gives focus back on close', async ({ page, api }) => {
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration retro').click();
		await trayAction(page, 'Open').click();

		const sheet = page.getByRole('dialog', { name: 'Migration retro' });
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText(memories[0].content);
		expect(
			api.calls.some((c) => c.method === 'GET' && c.path === `/v1/memory/${brainItemID(4)}`)
		).toBe(true);
		// In the active vault: editable where memories live.
		await expect(sheet.getByRole('link', { name: 'Open in Memories' })).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(sheet).toHaveCount(0);
		await expect(trayAction(page, 'Open')).toBeFocused();
		// Closing the sheet leaves the selection alone.
		await expect(chips(page)).toHaveCount(1);
	});

	test('a memory’s detail links to it in the graph', async ({ page }) => {
		await gotoApp(page, '/memories?memory=mem-1');
		const link = page.getByRole('link', { name: 'Show in graph' });
		await expect(link).toBeVisible();
		await expect(link).toHaveAttribute('href', /brain\?focus=MEM-1$/);
	});

	test('opening Filters closes the reasoning panel, and it stays closed', async ({ page }) => {
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await trayAction(page, 'Ask').click();
		await expect(reasoningPanel(page)).toBeVisible();

		await openFilters(page);
		await expect(reasoningPanel(page)).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveCount(0);
		await expect(reasoningPanel(page)).toHaveCount(0);
	});

	test('below the docking width the reasoning sheet gives focus back to the tray', async ({
		page
	}) => {
		await page.setViewportSize({ width: 960, height: 800 });
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await trayAction(page, 'Ask').click();

		// A sheet, not the docked panel.
		const sheet = page.getByRole('dialog', { name: 'Ask your graph' });
		await expect(sheet).toBeVisible();
		await expect(reasoningPanel(page)).toHaveCount(0);
		await expect(sheet.getByRole('textbox', { name: 'Question' })).toBeFocused();

		await page.keyboard.press('Escape');
		await expect(sheet).toHaveCount(0);
		await expect(trayAction(page, 'Ask')).toBeFocused();
	});

	test('Explain connection on two notes asks one question', async ({ page, api }) => {
		let streams = 0;
		let body: unknown = null;
		await page.route('**/v1/knowledge/reason/stream', (route) => {
			streams++;
			body = route.request().postDataJSON();
			return fulfillReasoning(route, 'Both cover the cutover.');
		});
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await row(page, 'Database cutover checklist').focus();
		await page.keyboard.press('Shift+Enter');

		await trayAction(page, 'Explain connection').click();
		const panel = reasoningPanel(page);
		await expect(panel).toContainText('Both cover the cutover.');
		await expect(panel.getByRole('textbox', { name: 'Question' })).toHaveValue(
			'How are "Migration write-up" and "Database cutover checklist" connected?'
		);
		await page.waitForTimeout(500);
		expect(streams).toBe(1);
		expect(JSON.stringify(body)).toContain('Migration write-up');
		expect(api.calls.some((c) => c.path === '/v1/knowledge/connections/explain')).toBe(false);
	});

	test('Open on a memory in another vault reads it from that vault, without the edit link', async ({
		page,
		api
	}) => {
		const id = brainItemID(17);
		const sent: (string | undefined)[] = [];
		page.on('request', (request) => {
			if (new URL(request.url()).pathname === `/v1/memory/${id}`) {
				sent.push(request.headers()['x-vault-id']);
			}
		});
		api.override(`GET /v1/memory/${id}`, {
			...memories[0],
			id,
			content: 'Critique notes from the Acme design review.'
		});
		await openBrain(page);
		await openList(page);
		await row(page, 'Design critique').click();
		await trayAction(page, 'Open').click();

		const sheet = page.getByRole('dialog', { name: 'Design critique' });
		await expect(sheet).toContainText('Critique notes from the Acme design review.');
		expect(sent).toEqual([BRAIN_TEAM_VAULT_ID]);
		await expect(sheet).toContainText('In Acme');
		await expect(sheet).toContainText('Switch to Acme to edit this memory.');
		await expect(sheet.getByRole('link', { name: 'Open in Memories' })).toHaveCount(0);
	});

	test('a focus that is gone over a shown graph, then Show full graph, brings the graph back', async ({
		page,
		api
	}) => {
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		api.override(`GET ${GRAPH_PATH}`, ({ url }: { url: URL }) =>
			url.searchParams.has('focus') ? withStatus(404, { error: 'not found' }) : brainGraphFor(url)
		);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await trayAction(page, 'Focus').click();
		await expect(page.getByTestId('brain-state')).toContainText('That is no longer in your graph');

		await page.getByRole('button', { name: 'Show full graph' }).click();
		await expect(page).not.toHaveURL(/focus=/);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await expect(page.getByTestId('brain-state')).toHaveCount(0);
	});

	test('a refused refetch says the graph is an earlier one, and Retry fetches it', async ({
		page,
		api
	}) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const stale = page.getByTestId('brain-stale');
		await expect(stale).toHaveCount(0);

		api.override(`GET ${GRAPH_PATH}`, withStatus(429, {}));
		await openFilters(page);
		await page.getByRole('button', { name: 'Acme', exact: true }).click();
		await page.keyboard.press('Escape');
		await expect(stale).toContainText('Showing an earlier graph');
		await expect(page.getByTestId('brain-status')).toHaveText('Showing an earlier graph');
		const before = seen.urls.length;

		api.override(`GET ${GRAPH_PATH}`, ({ url }: { url: URL }) => brainGraphFor(url));
		await stale.getByRole('button', { name: 'Retry' }).focus();
		await page.keyboard.press('Enter');
		await expect(stale).toHaveCount(0);
		// The button went with the banner; focus did not fall to <body>.
		await expect(page.getByRole('button', { name: 'List', exact: true })).toBeFocused();
		expect(seen.urls.length).toBe(before + 1);
		expect(seen.urls[seen.urls.length - 1].searchParams.get('vaults')).toBe(PERSONAL_VAULT_ID);
	});

	test('a truncated graph says it shows the most recent items', async ({ page, api }) => {
		api.override(`GET ${GRAPH_PATH}`, ({ url }: { url: URL }) => brainGraphTruncated(url));
		await openBrain(page);
		await expect(page.getByTestId('brain-truncated')).toHaveText(
			`Most recent ${brainCounts.notes} shown`
		);
		const search = page.getByRole('combobox', { name: 'Search notes and memories' });
		await search.fill('zzzz');
		const noMatch = `No match in the ${brainCounts.notes} most recent notes and memories.`;
		// Shown under the search, and said through its status region.
		await expect(page.getByText(noMatch).first()).toBeVisible();
		await expect(page.getByRole('status').filter({ hasText: noMatch })).toHaveCount(1);
		await search.fill('');
		await openList(page);
		await expect(listRegion(page)).toContainText(`Most recent ${brainCounts.notes} shown`);
	});

	test('a focus deep link selects its point, and authors are not offered', async ({ page }) => {
		const seen = countGraphRequests(page);
		await openBrain(page, `/brain?focus=${brainItemID(4).toLowerCase()}`);
		await expect(chips(page)).toHaveCount(1);
		await expect(chips(page)).toContainText('Migration retro');
		await openList(page);
		await expect(row(page, 'Migration retro')).toHaveAttribute('aria-pressed', 'true');
		await page.waitForTimeout(AFTER_DEBOUNCE_MS);
		expect(seen.urls.length).toBe(1);

		await openFilters(page);
		await expect(page.getByRole('switch', { name: 'Authors' })).toBeDisabled();
		await expect(page.getByRole('dialog', { name: 'Filters' })).toContainText(
			'Not shown in a focused graph'
		);
		await expect(page.getByRole('radio', { name: 'Author' })).toBeDisabled();
	});

	test('with the list closed, Tab goes from the toolbar to the tray', async ({ page }) => {
		await openBrain(page);
		await pickFromSearch(page, 'Migration write', 'Note');
		await expect(chips(page)).toHaveCount(1);
		await expect(listElement(page)).toHaveAttribute('inert', '');

		await page.getByRole('button', { name: 'List', exact: true }).focus();
		const target = tray(page).getByRole('button', { name: /^Remove Migration write-up/ });
		let reached = false;
		for (let i = 0; i < 3 && !reached; i++) {
			await page.keyboard.press('Tab');
			reached = await target.evaluate((el) => el === document.activeElement);
		}
		expect(reached, 'the first chip button within 3 Tabs of the List button').toBe(true);
	});

	test('a vault set the account cannot read offers every vault instead', async ({ page, api }) => {
		api.override(`GET ${GRAPH_PATH}`, withStatus(403, { error: 'forbidden' }));
		await gotoApp(page, '/brain?vaults=99999999-9999-4999-8999-999999999999');
		const alert = page.getByRole('alert');
		await expect(alert).toContainText('The graph did not load');
		await expect(alert).toContainText('Some of these vaults are not available to you.');
		await expect(alert.getByRole('button', { name: 'Retry' })).toBeVisible();

		api.override(`GET ${GRAPH_PATH}`, ({ url }: { url: URL }) => brainGraphFor(url));
		await alert.getByRole('button', { name: 'Show all vaults' }).click();
		await expect(page).not.toHaveURL(/vaults=/);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
	});

	test('colour by Type lists its keys with their dots', async ({ page }) => {
		await openBrain(page);
		await openFilters(page);
		const legend = page.getByRole('list', { name: 'Colour key' });
		await expect(legend).toHaveCount(0);
		await page.getByRole('dialog', { name: 'Filters' }).getByText('Type', { exact: true }).click();
		await expect(legend).toBeVisible();
		await expect(legend.getByRole('listitem').first()).toContainText('Note');
		await expect(legend).toContainText('Memory');
		// Hubs are drawn as rings, not in a key's colour, so they are not listed.
		await expect(legend).not.toContainText('Tag');
	});

	test('the search is a search landmark whose results list is always there', async ({ page }) => {
		await openBrain(page);
		const search = page.getByRole('search');
		await expect(search.getByRole('combobox', { name: 'Search notes and memories' })).toBeVisible();
		await expect(page.locator('#brain-search-results')).toBeAttached();
		await expect(page.locator('#brain-search-results')).toBeHidden();
	});

	test('docking the reasoning panel closes the list when the canvas would be too narrow', async ({
		page
	}) => {
		// 1280 wide: the page is about 61rem, room to dock (56rem) but not for the list too.
		await page.setViewportSize({ width: 1280, height: 820 });
		await openBrain(page);
		await openList(page);
		const listButton = page.getByRole('button', { name: 'List', exact: true });
		await expect(listButton).toHaveAttribute('aria-expanded', 'true');
		await row(page, 'Migration write-up').click();
		await trayAction(page, 'Ask').click();
		await expect(reasoningPanel(page)).toBeVisible();
		await expect(listButton).toHaveAttribute('aria-expanded', 'false');
	});
	test('a refresh starting drops the switch note, so it is not said again after', async ({
		page
	}) => {
		await needsWebGL2(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		await switchView(page, '3D');
		const status = page.getByTestId('brain-status');
		await expect(status).toHaveText('Showing the 3D constellation');

		await openFilters(page);
		await page.getByRole('switch', { name: 'Similar' }).click();
		await page.keyboard.press('Escape');
		await expect(counts(page)).toHaveText(
			countsText(brainCounts.notes, brainCounts.links + brainCounts.similarLinks)
		);
		await expect(status).toHaveText('');
	});

	test('in forced-colours mode a ring is drawn on the focused control only', async ({ page }) => {
		await page.emulateMedia({ forcedColors: 'active' });
		type Ring = { style: string; width: string; color: string };
		const ring = (locator: Locator): Promise<Ring> =>
			locator.evaluate((el) => {
				const s = getComputedStyle(el);
				return { style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor };
			});
		const none = (r: Ring) => r.style === 'none' || parseFloat(r.width) === 0;
		const drawn = (r: Ring) =>
			r.style === 'solid' &&
			r.width === '2px' &&
			r.color !== 'transparent' &&
			r.color !== 'rgba(0, 0, 0, 0)';
		/** Tabs until `target` has focus, so `:focus-visible` comes from the keyboard. */
		async function tabTo(target: Locator, max: number): Promise<void> {
			for (let i = 0; i < max; i++) {
				await page.keyboard.press('Tab');
				if (await target.evaluate((el) => el === document.activeElement)) return;
			}
			throw new Error(`not reached in ${max} Tabs`);
		}
		const listButton = page.getByRole('button', { name: 'List', exact: true });

		await openBrain(page);
		await pickFromSearch(page, 'Migration write', 'Note');
		await expect(chips(page)).toHaveCount(1);

		// A tray button.
		const remove = tray(page).getByRole('button', { name: /^Remove Migration write-up/ });
		expect(none(await ring(remove)), 'unfocused tray button').toBe(true);
		await listButton.focus();
		await tabTo(remove, 3);
		expect(drawn(await ring(remove)), 'focused tray button').toBe(true);

		// List rows: one focused through the keyboard, one not.
		await listButton.click();
		const first = row(page, 'Migration rollback plan');
		const second = row(page, 'Migration write-up');
		expect(none(await ring(first)), 'unfocused row').toBe(true);
		await listButton.focus();
		// Past the tray's chip, five actions and Clear, then the list's Close.
		await tabTo(first, 12);
		expect(drawn(await ring(first)), 'focused row').toBe(true);
		expect(none(await ring(second)), 'the row next to it').toBe(true);
		await page.keyboard.press('Escape');

		// Filter chips.
		await openFilters(page);
		const acme = page.getByRole('button', { name: 'Acme', exact: true });
		const personal = page.getByRole('button', { name: 'Personal', exact: true });
		expect(none(await ring(acme)), 'unfocused chip').toBe(true);
		await tabTo(acme, 20);
		expect(drawn(await ring(acme)), 'focused chip').toBe(true);
		expect(none(await ring(personal)), 'the chip next to it').toBe(true);
	});
});

test.describe('/brain on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	async function box(locator: ReturnType<Page['locator']>) {
		const b = await locator.boundingBox();
		if (!b) throw new Error('not on screen');
		return b;
	}

	function overlaps(
		a: { x: number; y: number; width: number; height: number },
		b: { x: number; y: number; width: number; height: number }
	): boolean {
		return (
			a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
		);
	}

	test('the list opens, a row selects, and the tray clears the dock and the capture button', async ({
		page
	}) => {
		await openBrain(page);
		await openList(page);
		await row(page, 'Migration write-up').click();
		await expect(row(page, 'Migration write-up')).toHaveAttribute('aria-pressed', 'true');
		await expect(tray(page)).toBeVisible();

		const trayBox = await box(tray(page));
		const dock = await box(page.getByRole('navigation', { name: 'Primary navigation' }));
		const capture = await box(page.getByRole('button', { name: 'Quick capture' }));
		expect(trayBox.y + trayBox.height).toBeLessThanOrEqual(dock.y);
		expect(overlaps(trayBox, capture), 'tray over the capture button').toBe(false);

		await page.getByRole('button', { name: 'Close list' }).click();
		const closed = await box(tray(page));
		expect(closed.y + closed.height).toBeLessThanOrEqual(dock.y);
		expect(overlaps(closed, capture), 'tray over the capture button').toBe(false);
	});

	test('the filter panel opens as a bottom sheet', async ({ page }) => {
		await openBrain(page);
		await openFilters(page);
		const sheet = await box(page.getByRole('dialog', { name: 'Filters' }));
		expect(Math.round(sheet.x)).toBe(0);
		expect(Math.round(sheet.width)).toBe(390);
		expect(Math.round(sheet.y + sheet.height)).toBe(844);
	});
});
