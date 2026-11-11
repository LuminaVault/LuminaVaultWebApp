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

import type { Page } from '@playwright/test';
import { ApiMock, withStatus } from './fixtures/api-mock';
import { expect, expectRootIsDark, gotoApp, test } from './fixtures/app';
import { brainCounts, brainGraphEmpty, brainGraphFor } from './fixtures/payloads';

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
	return `${plural(notes, 'note')} · ${plural(links, 'link')}`;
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

function row(page: Page, label: string) {
	return listRegion(page).getByRole('button').filter({ hasText: label });
}

test.describe('/brain', () => {
	test('shows note and link counts matching the graph, from one request', async ({ page }) => {
		const seen = countGraphRequests(page);
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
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
		const search = page.getByRole('combobox', { name: 'Search notes and tags' });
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

		await expect(page.getByTestId('brain-state')).toContainText(
			'That note is no longer in your graph'
		);
		await expect(page.getByTestId('brain-status')).toHaveText(
			'That note is no longer in your graph'
		);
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
		const draws = () => page.getByTestId('brain-canvas').getAttribute('data-draws');

		// Wait for a still picture.
		await expect.poll(async () => (await snapshot()) === (await snapshot())).toBe(true);
		const dark = await snapshot();
		const drawsBefore = Number(await draws());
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

		await expect.poll(async () => Number(await draws())).toBeGreaterThan(drawsBefore);
		await expect.poll(snapshot).not.toBe(dark);
		await expect(page).toHaveURL(/\/brain$/);
		await other.close();
	});
	test('the first load says it is mapping, then shows the graph', async ({ page }) => {
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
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

	test('a refetch shows a thin progress bar and keeps the graph', async ({ page }) => {
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));

		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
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
		const width = () => region.evaluate((el) => el.getBoundingClientRect().width);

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

		// Reached through "Skip to list" without opening it, Escape still hides it.
		await page.getByRole('link', { name: 'Skip to list' }).focus();
		await page.keyboard.press('Enter');
		await expect(row(page, 'Migration rollback plan')).toBeFocused();
		expect(await width()).toBeGreaterThan(1);
		await page.keyboard.press('Escape');
		await expect(listButton).toBeFocused();
		await expect.poll(width).toBeLessThanOrEqual(1);
	});

	test('switching 2D and 3D leaves the graph alone and the history short', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openBrain(page);
		await expect(counts(page)).toHaveText(countsText(brainCounts.notes, brainCounts.links));
		const host = page.getByTestId('brain-canvas');
		const snapshot = () =>
			host.locator('canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL());
		await expect.poll(async () => (await snapshot()) === (await snapshot())).toBe(true);
		const picture = await snapshot();
		const draws = Number(await host.getAttribute('data-draws'));
		const history = await page.evaluate(() => history.length);

		const view = page.getByRole('group', { name: 'View' });
		await view.getByRole('button', { name: '3D' }).click();
		await expect(page).toHaveURL(/view=3d/);
		await view.getByRole('button', { name: '2D' }).click();
		await expect(page).not.toHaveURL(/view=/);
		await page.waitForTimeout(500);

		// Not one frame: the toolbar changed, the graph did not, so nothing is
		// handed to the renderer (a stray setData costs a draw each time).
		expect(Number(await host.getAttribute('data-draws'))).toBe(draws);
		expect(await snapshot()).toBe(picture);
		expect(await page.evaluate(() => history.length)).toBe(history);
	});

	test('page keys stay out of the way outside the page', async ({ page }) => {
		await openBrain(page);
		const search = page.getByRole('combobox', { name: 'Search notes and tags' });
		await page.locator('nav[aria-label="Sections"] a[href="/memories"]').focus();
		await page.keyboard.press('/');
		await expect(search).not.toBeFocused();
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await page.keyboard.press('/');
		await expect(search).toBeFocused();
	});
});
