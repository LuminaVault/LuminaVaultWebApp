/**
 * Open conversations as tabs.
 *
 * The assertion that matters is the refetch count. Before tabs, switching
 * between conversations rebuilt the view model and reloaded the thread, so a
 * turn still running in the one you left lost its trail and its streaming
 * answer. Keeping a view model per tab means switching back reads nothing
 * from the server — and that is measurable here, where "it looked the same"
 * would not be.
 */

import { expect, gotoApp, test } from './fixtures/app';
import { chatInbox } from './fixtures/payloads';

const second = {
	...chatInbox.items[0],
	id: 'conv-2',
	title: 'Launch checklist',
	preview: 'Anything blocking Friday?'
};

function thread(id: string, text: string) {
	return {
		conversation: { id, title: id, createdAt: new Date(0).toISOString() },
		messages: [{ id: `${id}-m1`, role: 'user', content: text }]
	};
}

test.describe('chat tabs', () => {
	test.beforeEach(async ({ api }) => {
		api.override('GET /v1/chat/inbox', { items: [chatInbox.items[0], second] });
		api.override('GET /v1/conversations/conv-1', thread('conv-1', 'First thread'));
		api.override('GET /v1/conversations/conv-2', thread('conv-2', 'Second thread'));
	});

	const tabs = (page: import('@playwright/test').Page) =>
		page.getByRole('navigation', { name: 'Open conversations' });

	test('one open conversation shows no strip', async ({ page }) => {
		await gotoApp(page, '/chat/conv-1');
		await expect(page.getByText('First thread')).toBeVisible();
		await expect(tabs(page)).toHaveCount(0);
	});

	test('a second conversation opens a tab beside the first', async ({ page }) => {
		await gotoApp(page, '/chat/conv-1');
		await page
			.getByRole('link', { name: /Launch checklist/ })
			.first()
			.click();
		await expect(page.getByText('Second thread')).toBeVisible();

		const strip = tabs(page);
		await expect(strip.getByRole('link')).toHaveText(['Migration planning', 'Launch checklist']);
		await expect(strip.getByRole('link', { name: 'Launch checklist' })).toHaveAttribute(
			'aria-current',
			'page'
		);
	});

	test('switching back keeps the view model instead of reloading the thread', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/chat/conv-1');
		await expect(page.getByText('First thread')).toBeVisible();
		await page
			.getByRole('link', { name: /Launch checklist/ })
			.first()
			.click();
		await expect(page.getByText('Second thread')).toBeVisible();

		await tabs(page).getByRole('link', { name: 'Migration planning' }).click();
		await expect(page).toHaveURL(/\/chat\/conv-1$/);
		await expect(page.getByText('First thread')).toBeVisible();

		expect(api.callsTo('GET', '/v1/conversations/conv-1')).toHaveLength(1);
	});

	test('closing the tab on screen moves to its neighbour', async ({ page }) => {
		await gotoApp(page, '/chat/conv-1');
		await page
			.getByRole('link', { name: /Launch checklist/ })
			.first()
			.click();
		await expect(page.getByText('Second thread')).toBeVisible();

		await tabs(page).getByRole('button', { name: 'Close Launch checklist' }).click();
		await expect(page).toHaveURL(/\/chat\/conv-1$/);
		await expect(page.getByText('First thread')).toBeVisible();
		await expect(tabs(page)).toHaveCount(0);
	});

	test('closing a background tab stays where you are', async ({ page }) => {
		await gotoApp(page, '/chat/conv-1');
		await page
			.getByRole('link', { name: /Launch checklist/ })
			.first()
			.click();
		await expect(page.getByText('Second thread')).toBeVisible();

		await tabs(page).getByRole('button', { name: 'Close Migration planning' }).click();
		await expect(page).toHaveURL(/\/chat\/conv-2$/);
	});
});
