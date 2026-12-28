/**
 * The search box on Memories. The server answers with `hits`: the id and text of
 * each memory found, not the whole memory.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const FOUND = {
	id: 'mem-9',
	content: 'The spare key is under the blue pot.',
	tags: ['home', 'keys'],
	createdAt: '2026-11-01T10:00:00Z',
	reviewState: 'pending'
};
const answer = {
	hits: [
		{ id: FOUND.id, content: FOUND.content, distance: 0.1, createdAt: FOUND.createdAt },
		{
			id: 'mem-1',
			content: 'The migration write-up is the through-line of this quarter.',
			distance: 0.4
		}
	],
	summary: 'The key is under the pot.'
};

test.describe('memory search', () => {
	test('shows what was found, and opens the whole memory', async ({ page, api }) => {
		api.override('POST /v1/memory/search', answer);
		api.override('GET /v1/memory/mem-9', FOUND);
		await gotoApp(page, '/memories');
		await expect(page.getByRole('button', { name: /Hermes gateways need/ })).toBeVisible();

		await page.getByLabel('Search memories').fill('spare key');
		expect(api.calls.some((c) => c.path === '/v1/memory/search')).toBe(false);
		await page.getByLabel('Search memories').press('Enter');

		await expect(page.getByRole('button', { name: /spare key is under/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /through-line of this quarter/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /Hermes gateways need/ })).toHaveCount(0);

		// A hit has no tags or review state. Editing from one would wipe the tags.
		await expect(page.getByRole('button', { name: 'Keep' })).toBeVisible();
		await page.getByRole('button', { name: 'Edit' }).click();
		await expect(page.getByLabel('Tags')).toHaveValue('home, keys');
	});

	test('says so when nothing matches, and Clear brings the list back', async ({ page, api }) => {
		api.override('POST /v1/memory/search', { hits: [], summary: '' });
		await gotoApp(page, '/memories');
		await page.getByLabel('Search memories').fill('unicorn');
		await page.getByLabel('Search memories').press('Enter');

		await expect(page.getByText('Nothing found', { exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Clear' }).click();
		await expect(page.getByRole('button', { name: /Hermes gateways need/ })).toBeVisible();
	});

	test('Retry after an error searches again', async ({ page, api }) => {
		api.override('POST /v1/memory/search', withStatus(503, { error: { message: 'Busy' } }));
		await gotoApp(page, '/memories');
		await page.getByLabel('Search memories').fill('spare key');
		await page.getByLabel('Search memories').press('Enter');
		await expect(page.getByRole('alert')).toBeVisible();

		api.override('POST /v1/memory/search', answer);
		api.override('GET /v1/memory/mem-9', FOUND);
		await page.getByRole('button', { name: 'Retry' }).click();
		await expect(page.getByRole('button', { name: /spare key is under/ })).toBeVisible();
	});

	test('?q= in the address searches at once', async ({ page, api }) => {
		api.override('POST /v1/memory/search', answer);
		api.override('GET /v1/memory/mem-9', FOUND);
		await gotoApp(page, '/memories?q=spare%20key');

		await expect(page.getByLabel('Search memories')).toHaveValue('spare key');
		await expect(page.getByRole('button', { name: /spare key is under/ })).toBeVisible();
		expect(api.calls.filter((c) => c.path === '/v1/memory/search')).toHaveLength(1);
	});

	test('a slow answer does not replace a list asked for since', async ({ page, api }) => {
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		api.override('POST /v1/memory/search', answer);
		await gotoApp(page, '/memories');
		await expect(page.getByRole('button', { name: /Hermes gateways need/ })).toBeVisible();
		await page.route('**/v1/memory/search', async (route) => {
			await held;
			await route.fallback();
		});

		await page.getByLabel('Search memories').fill('spare key');
		await page.getByLabel('Search memories').press('Enter');
		await expect(page.getByRole('button', { name: 'Searching…' })).toBeVisible();
		await page.getByRole('button', { name: 'Clear' }).click();
		await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeEnabled();

		const answered = page.waitForResponse('**/v1/memory/search');
		release();
		await answered;
		await expect(page.getByRole('button', { name: /Hermes gateways need/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /spare key is under/ })).toHaveCount(0);
	});
});
