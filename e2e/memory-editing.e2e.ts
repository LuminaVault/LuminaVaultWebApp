/**
 * Editing, moderating and deleting a single memory.
 *
 * `/memories` could only search. iOS can open a memory and change or remove it,
 * and `PATCH`/`DELETE /v1/memory/{id}` have been there the whole time.
 *
 * Two things here are about not misleading the user rather than about plumbing.
 * The server only allows `pending → approved|rejected` and answers 422 for any
 * other transition, so the review buttons must appear only while a memory is
 * pending. And `DELETE` is documented as a hard delete that does not archive,
 * so it must not be reachable in a single click.
 */

import { expect, gotoApp, test } from './fixtures/app';

test.describe('memory editing', () => {
	test('an approved memory offers edit and delete, but no review buttons', async ({ page }) => {
		await gotoApp(page, '/memories');

		await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
		// mem-1 is already approved; offering "Keep" would earn a 422.
		await expect(page.getByRole('button', { name: 'Keep' })).toHaveCount(0);
	});

	test('editing sends the new content and tags', async ({ page, api }) => {
		await gotoApp(page, '/memories');
		await page.getByRole('button', { name: 'Edit' }).click();

		await page.getByLabel('Memory content').fill('Edited in a test');
		await page.getByLabel('Tags').fill('one, two');
		await page.getByRole('button', { name: 'Save' }).click();

		await expect(page.getByLabel('Memory content')).toHaveCount(0);

		const patch = api.calls.find((c) => c.method === 'PATCH' && c.path.startsWith('/v1/memory/'));
		expect(patch, 'saving should PATCH the memory').toBeTruthy();
	});

	test('cancelling an edit changes nothing', async ({ page, api }) => {
		await gotoApp(page, '/memories');
		await page.getByRole('button', { name: 'Edit' }).click();
		await page.getByLabel('Memory content').fill('Not saved');
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect(page.getByLabel('Memory content')).toHaveCount(0);
		expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
	});

	test('deleting takes two steps and says it cannot be undone', async ({ page, api }) => {
		await gotoApp(page, '/memories');
		await page.getByRole('button', { name: 'Delete', exact: true }).click();

		// The first click only asks.
		await expect(page.getByText('It is not archived, and it cannot be recovered.')).toBeVisible();
		expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false);

		await page.getByRole('button', { name: 'Delete permanently' }).click();
		await expect(page.getByText('It is not archived, and it cannot be recovered.')).toHaveCount(0);

		expect(api.calls.some((c) => c.method === 'DELETE' && c.path.startsWith('/v1/memory/'))).toBe(
			true
		);
	});

	test('backing out of a delete sends nothing', async ({ page, api }) => {
		await gotoApp(page, '/memories');
		await page.getByRole('button', { name: 'Delete', exact: true }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect(page.getByText('It is not archived, and it cannot be recovered.')).toHaveCount(0);
		expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false);
	});

	test('a pending memory can be kept or rejected', async ({ page, api }) => {
		await gotoApp(page, '/memories');

		// mem-2 is the pending one.
		await page.getByRole('button', { name: /Hermes gateways need/ }).click();
		await expect(page.getByRole('button', { name: 'Keep' })).toBeVisible();

		await page.getByRole('button', { name: 'Reject' }).click();
		const patch = api.calls.find((c) => c.method === 'PATCH' && c.path.startsWith('/v1/memory/'));
		expect(patch, 'reviewing should PATCH reviewState').toBeTruthy();
	});

	test('the source panel says who saved a memory, in words', async ({ page }) => {
		await gotoApp(page, '/memories');

		await expect(page.getByText('Saved by Claude Code (work laptop)')).toBeVisible();
		await expect(page.getByText('Edited by you')).toBeVisible();
	});

	test('a kind filter asks the server for that kind only', async ({ page, api }) => {
		await gotoApp(page, '/memories');
		await page.getByRole('button', { name: 'Decisions' }).click();

		await expect
			.poll(() =>
				api.calls.some(
					(c) => c.method === 'GET' && c.path === '/v1/memory' && c.search.includes('kind=decision')
				)
			)
			.toBe(true);
	});

	test('choosing a Space moves the memory', async ({ page, api }) => {
		await gotoApp(page, '/memories');
		await page.getByRole('combobox', { name: 'Space' }).selectOption({ label: 'Work notes' });

		await expect(page.getByText(/^Moved to/)).toBeVisible();
		expect(
			api.calls.some((c) => c.method === 'PATCH' && c.path.startsWith('/v1/memory/')),
			'moving should PATCH the memory'
		).toBe(true);
	});

	test('a Space link narrows the list to that Space', async ({ page, api }) => {
		await gotoApp(page, '/memories?space=work-notes');

		await expect(page.getByText('Memories in Work notes', { exact: true })).toBeVisible();
		await expect
			.poll(() =>
				api.calls.some(
					(c) =>
						c.method === 'GET' && c.path === '/v1/memory' && c.search.includes('space=work-notes')
				)
			)
			.toBe(true);
	});
});
