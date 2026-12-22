/**
 * Tasks — the todo list a person can work from.
 *
 * It was read-only until 2026-12-22. What matters here is that every control
 * sends the change the server reads, and that a refused change is put back
 * with a reason: a tick that silently failed is worse than no tick.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

test.describe('tasks', () => {
	test('lists open todos, with done ones folded away', async ({ page }) => {
		await gotoApp(page, '/tasks');
		await expect(
			page.getByRole('list', { name: 'Open todos' }).getByText('Publish the write-up')
		).toBeVisible();
		await expect(page.getByText('Reply to Hermes thread')).toBeHidden();
		await page.getByText('Done (1)').click();
		await expect(page.getByText('Reply to Hermes thread')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Reminders' })).toBeVisible();
	});

	test('Enter adds a todo, due on the day that was picked', async ({ page, api }) => {
		await gotoApp(page, '/tasks');
		await page.getByLabel('Due date for the new todo').fill('2026-03-01');
		await page.getByLabel('New todo', { exact: true }).fill('Book the flight');
		await page.getByLabel('New todo', { exact: true }).press('Enter');

		const added = page.getByRole('listitem').filter({ hasText: 'Book the flight' });
		await expect(added).toContainText('Mar 1, 2026');
		await expect(page.getByLabel('New todo', { exact: true })).toHaveValue('');
		expect(api.callsTo('POST', '/v1/todos').map((call) => call.body)).toEqual([
			{ title: 'Book the flight', dueAt: '2026-03-01T00:00:00Z' }
		]);
	});

	test('ticking a todo moves it to done', async ({ page, api }) => {
		await gotoApp(page, '/tasks');
		await page.getByLabel('Done: Publish the write-up').check();
		await expect(page.getByText('Done (2)')).toBeVisible();
		await expect(page.getByText('Nothing open.')).toBeVisible();
		expect(api.callsTo('PATCH', '/v1/todos/todo-1').map((call) => call.body)).toEqual([
			{ done: true }
		]);
	});

	test('a refused tick is put back, with the reason', async ({ page, api }) => {
		api.override(
			'PATCH /v1/todos/todo-1',
			withStatus(409, { error: { message: 'Vault is locked' } })
		);
		await gotoApp(page, '/tasks');
		await page.getByLabel('Done: Publish the write-up').click();
		await expect(page.getByRole('alert')).toContainText('Vault is locked');
		await expect(page.getByLabel('Done: Publish the write-up')).not.toBeChecked();
		await expect(page.getByText('Done (1)')).toBeVisible();
	});

	test('renames in place, sending only what changed', async ({ page, api }) => {
		await gotoApp(page, '/tasks');
		await page.getByRole('button', { name: 'Edit Publish the write-up' }).click();
		const title = page.getByLabel('Title', { exact: true });
		await expect(title).toBeFocused();
		await title.fill('Publish it on Friday');
		await title.press('Enter');
		await expect(page.getByRole('button', { name: 'Edit Publish it on Friday' })).toBeFocused();
		expect(api.callsTo('PATCH', '/v1/todos/todo-1').map((call) => call.body)).toEqual([
			{ title: 'Publish it on Friday' }
		]);
	});

	test('asks before moving a note to Trash', async ({ page, api }) => {
		await gotoApp(page, '/tasks');
		const open = page.getByRole('button', { name: 'Move Publish the write-up to Trash' });
		const dialog = page.getByRole('dialog');

		await open.click();
		await expect(dialog).toContainText('is a note in your vault');
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(dialog).toBeHidden();
		expect(api.callsTo('DELETE', '/v1/todos/todo-1')).toHaveLength(0);

		await open.click();
		await dialog.getByRole('button', { name: 'Move to Trash' }).click();
		await expect(open).toHaveCount(0);
		// Not lost to the page: the next Tab carries on from the list.
		await expect(page.getByRole('region', { name: 'Todos' })).toBeFocused();
		expect(api.callsTo('DELETE', '/v1/todos/todo-1')).toHaveLength(1);
	});

	test('todos still work when projects cannot load', async ({ page, api }) => {
		api.override('GET /v1/projects', withStatus(500));
		await gotoApp(page, '/tasks');
		await expect(page.getByText('Publish the write-up')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
	});
});
