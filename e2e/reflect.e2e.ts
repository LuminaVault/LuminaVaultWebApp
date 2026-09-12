/**
 * Reflect — the three synth-cluster skills, on the web.
 *
 * All three go through `POST /v1/skills/{name}/run`, and the skill's `name` is
 * a server contract rather than a label, so the test asserts the path each card
 * actually calls.
 *
 * The behavioural difference worth pinning is `beliefs`: it traces how a stance
 * changed, so it needs a topic. The other two run open-ended over the whole
 * vault. Saying that up front beats letting someone wait for a run that was
 * never going to work.
 */

import { expect, gotoApp, test } from './fixtures/app';

test.describe('reflect', () => {
	test('offers the three reflections', async ({ page }) => {
		await gotoApp(page, '/reflect');

		for (const title of ['Patterns', 'Contradictions', 'Beliefs']) {
			await expect(page.getByRole('button', { name: new RegExp(title) })).toBeVisible();
		}
	});

	test('patterns runs without a topic', async ({ page, api }) => {
		await gotoApp(page, '/reflect');
		await page.getByRole('button', { name: /Patterns/ }).click();

		const run = page.getByRole('button', { name: 'Reflect', exact: true });
		await expect(run).toBeEnabled();
		await run.click();

		await expect(page.getByText('The migration write-up keeps coming back.')).toBeVisible();
		expect(api.calls.some((c) => c.method === 'POST' && c.path === '/v1/skills/patterns/run')).toBe(
			true
		);
	});

	test('beliefs will not run until it has something to trace', async ({ page }) => {
		await gotoApp(page, '/reflect');
		await page.getByRole('button', { name: /Beliefs/ }).click();

		await expect(page.getByRole('button', { name: 'Reflect', exact: true })).toBeDisabled();
		await expect(page.getByText(/needs a topic/)).toBeVisible();

		await page.getByLabel('Topic').fill('remote work');
		await expect(page.getByRole('button', { name: 'Reflect', exact: true })).toBeEnabled();
	});

	test('each card calls its own skill', async ({ page, api }) => {
		await gotoApp(page, '/reflect');
		await page.getByRole('button', { name: /Contradictions/ }).click();
		await page.getByRole('button', { name: 'Reflect', exact: true }).click();

		expect(
			api.calls.some((c) => c.method === 'POST' && c.path === '/v1/skills/contradictions/run')
		).toBe(true);
	});

	test('the saved reflection is reachable in the vault', async ({ page }) => {
		await gotoApp(page, '/reflect');
		await page.getByRole('button', { name: /Patterns/ }).click();
		await page.getByRole('button', { name: 'Reflect', exact: true }).click();

		await expect(
			page.getByRole('link', { name: 'reflections/2026-09-12/patterns-untitled.md' })
		).toHaveAttribute('href', '/vault?path=reflections%2F2026-09-12%2Fpatterns-untitled.md');
	});

	test('going back clears the previous result', async ({ page }) => {
		await gotoApp(page, '/reflect');
		await page.getByRole('button', { name: /Patterns/ }).click();
		await page.getByRole('button', { name: 'Reflect', exact: true }).click();
		await expect(page.getByText('The migration write-up keeps coming back.')).toBeVisible();

		await page.getByRole('button', { name: 'Back to reflections' }).click();
		await page.getByRole('button', { name: /Beliefs/ }).click();

		// A stale result under a different skill's heading would be a lie.
		await expect(page.getByText('The migration write-up keeps coming back.')).toHaveCount(0);
	});
});
