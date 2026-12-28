/**
 * When the app's own scripts cannot be loaded, as can happen for a moment after
 * a deploy: reload once, and if that does not help, say so.
 *
 * Needs the built app: the dev server has other file names and no preload events.
 */

import type { Page } from '@playwright/test';
import { expect, gotoApp, test } from './fixtures/app';

/** The scripts that start the app, and the ones that belong to the page itself. */
const FIRST_SCRIPTS = {
	'the start script': /\/_app\/immutable\/entry\/start\.[^/]+\.js/,
	'the root layout': /\/_app\/immutable\/nodes\/0\.[^/]+\.js/,
	"the page's own script": /\/_app\/immutable\/nodes\/(?![01]\.)\d+\.[^/]+\.js/
};

/** Answers 404 for `script` during the first `loads` page loads. Counts the loads. */
async function breakScript(page: Page, script: RegExp, loads: number) {
	const seen = { documents: 0, broken: 0 };
	page.on('request', (request) => {
		if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.documents++;
	});
	await page.route(script, async (route) => {
		if (seen.documents > loads) return route.fallback();
		seen.broken++;
		return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' });
	});
	return seen;
}

const notice = (page: Page) =>
	page.getByRole('alert').filter({ hasText: 'Could not load the app' });

test.describe('a script of the app that does not load', () => {
	for (const [name, script] of Object.entries(FIRST_SCRIPTS)) {
		test(`${name} failing once: the app opens by itself`, async ({ page, pageErrors }) => {
			const seen = await breakScript(page, script, 1);
			await page.goto('/memories');

			await expect(page.getByRole('heading', { name: 'Memories' })).toBeVisible();
			await expect(notice(page)).toHaveCount(0);
			expect(seen.broken).toBeGreaterThan(0);
			expect(seen.documents).toBe(2);
			// Forgotten once the app runs, so the next failure gets its own reload.
			expect(await page.evaluate(() => sessionStorage.getItem('lv-boot-reloaded'))).toBeNull();
			pageErrors.length = 0; // The first load is meant to fail.
		});

		test(`${name} always failing: one reload, then a message`, async ({ page, pageErrors }) => {
			const seen = await breakScript(page, script, Infinity);
			await page.goto('/memories');

			await expect(notice(page)).toBeVisible();
			await page.waitForTimeout(3000); // Longer than the wait before a reload.
			expect(seen.documents).toBe(2);
			await expect(notice(page)).toBeVisible();

			await page.unroute(script);
			await page.getByRole('button', { name: 'Reload' }).click();
			await expect(page.getByRole('heading', { name: 'Memories' })).toBeVisible();
			await expect(notice(page)).toHaveCount(0);
			pageErrors.length = 0;
		});
	}

	for (const path of ['/memories', '/login', '/vault/create']) {
		test(`the message replaces "Loading…" on ${path}`, async ({ page, pageErrors }) => {
			await breakScript(page, FIRST_SCRIPTS['the start script'], Infinity);
			await page.goto(path);

			await expect(notice(page)).toBeVisible();
			const covering = await page.getByText('Loading…', { exact: true }).evaluate((loading) => {
				const box = loading.getBoundingClientRect();
				const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
				return top?.closest('[role="alert"]') !== null;
			});
			expect(covering).toBe(true);
			pageErrors.length = 0;
		});
	}

	test('a page that reads without scripts keeps its text', async ({ page, pageErrors }) => {
		await breakScript(page, FIRST_SCRIPTS['the start script'], Infinity);
		await page.goto('/privacy');

		await expect(notice(page)).toBeVisible();
		await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
		pageErrors.length = 0;
	});

	test('once the app runs, a failed script never reloads over unsaved text', async ({
		page,
		pageErrors
	}) => {
		const seen = await breakScript(page, /\/nothing-is-broken$/, 0);
		await gotoApp(page, '/memories');
		await page.getByRole('button', { name: 'Edit' }).click();
		await page.getByLabel('Memory content').fill('Not saved yet');

		await page.evaluate(() => {
			dispatchEvent(new Event('vite:preloadError'));
			void Promise.reject(new TypeError('Failed to fetch dynamically imported module: /x.js'));
		});
		await page.waitForTimeout(3000);

		await expect(page.getByLabel('Memory content')).toHaveValue('Not saved yet');
		await expect(notice(page)).toHaveCount(0);
		expect(seen.documents).toBe(1);
		pageErrors.length = 0;
	});
});
