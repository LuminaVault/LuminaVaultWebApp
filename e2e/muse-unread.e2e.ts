/**
 * Muse stage D on the web: the unread badge for proactive messages.
 *
 * The counting rules are unit-tested (`unread.test.ts`,
 * `chat-unread.svelte.test.ts`). This file checks the wiring: the inbox row
 * for the Hermie thread reaches the sidebar Chat item, the phone dock and the
 * conversation list; opening the thread clears all of them and the clear
 * survives a reload; and an already-seen thread is not even fetched.
 *
 * Set `MUSE_SHOTS=<dir>` to also write the review screenshots (dark and
 * light, 390 and 1280 wide).
 */
import type { Page } from '@playwright/test';
import { expect, gotoApp, test, type ThemeMode } from './fixtures/app';
import type { ApiMock } from './fixtures/api-mock';
import { chatInbox } from './fixtures/payloads';

const SHOTS = process.env.MUSE_SHOTS;

const HERMIE_ID = 'conv-hermie';
const LAST_MESSAGE_AT = '2026-09-24T06:00:05Z';

const hermieRow = {
	...chatInbox.items[0],
	id: HERMIE_ID,
	title: 'Hermie',
	preview: 'Good morning. Three things today…',
	messageCount: 4,
	lastMessageAt: LAST_MESSAGE_AT,
	sourceLabel: 'Lumina'
};

/* Yesterday's briefing was answered, so only this morning's is new. */
const hermieThread = {
	conversation: { id: HERMIE_ID, title: 'Hermie', createdAt: '2026-09-22T06:00:00Z' },
	messages: [
		{
			id: 'p1',
			role: 'assistant',
			origin: 'proactive',
			sourceLabel: 'daily-brief',
			createdAt: '2026-09-23T06:00:00Z',
			content: 'Good morning. Dry weather until Friday.'
		},
		{ id: 'u1', role: 'user', content: 'Thanks!', createdAt: '2026-09-23T08:30:00Z' },
		{
			id: 'r1',
			role: 'assistant',
			origin: 'reply',
			content: 'Any time.',
			createdAt: '2026-09-23T08:30:02Z'
		},
		{
			id: 'p2',
			role: 'assistant',
			origin: 'proactive',
			sourceLabel: 'daily-brief',
			createdAt: '2026-09-24T06:00:00Z',
			content:
				'Good morning. **Three things today:** the migration review at 10:00, a reply owed to Marta, and rain from noon.'
		}
	]
};

const LABEL = /1 new message from Hermie/;

function mockHermie(api: ApiMock): void {
	api.override('GET /v1/chat/inbox', { items: [hermieRow, chatInbox.items[0]] });
	api.override(`GET /v1/conversations/${HERMIE_ID}`, hermieThread);
	api.override('GET /v1/hermes/artifacts', { artifacts: [] });
}

const sidebarChat = (page: Page) =>
	page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: /^Chat/ });
const hermieEntry = (page: Page) =>
	page.getByRole('link', { name: /^Hermie/ }).filter({ hasText: 'Good morning' });

test.describe('Unread badge for proactive messages', () => {
	test.beforeEach(({ api }) => mockHermie(api));

	test('badges the sidebar Chat item and the Hermie entry, then clears on open', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/home');
		await expect(sidebarChat(page)).toHaveAccessibleName(LABEL);
		await expect(sidebarChat(page).getByTestId('unread-badge')).toHaveText(/^1/);

		await sidebarChat(page).click();
		await expect(hermieEntry(page)).toHaveAccessibleName(LABEL);
		// The other thread carries no badge.
		await expect(page.getByRole('link', { name: /^Migration planning/ })).not.toHaveAccessibleName(
			LABEL
		);

		await hermieEntry(page).click();
		await expect(page.getByText('Three things today:')).toBeVisible();
		await expect(page.getByTestId('unread-badge')).toHaveCount(0);

		// The clear is the watermark in localStorage, so it survives a reload.
		await gotoApp(page, '/home');
		await expect(sidebarChat(page)).toHaveAccessibleName(/^Chat$/);
		await expect(page.getByTestId('unread-badge')).toHaveCount(0);
		expect(api.callsTo('GET', '/v1/chat/inbox').length).toBeGreaterThan(1);
	});

	test('does not fetch a thread this browser has already seen', async ({ page, api }) => {
		await page.addInitScript(
			([id, at]) => localStorage.setItem(`lv.chat.seen.${id}`, at),
			[HERMIE_ID, LAST_MESSAGE_AT]
		);
		await gotoApp(page, '/home');
		await expect.poll(() => api.callsTo('GET', '/v1/chat/inbox').length).toBeGreaterThan(0);
		await expect(sidebarChat(page)).toHaveAccessibleName(/^Chat$/);
		expect(api.callsTo('GET', `/v1/conversations/${HERMIE_ID}`)).toEqual([]);
	});

	test('badges the phone dock and the conversations button', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await gotoApp(page, '/home');
		const dockChat = page
			.getByRole('navigation', { name: 'Primary navigation' })
			.getByRole('link', { name: /^Chat/ });
		await expect(dockChat).toHaveAccessibleName(LABEL);

		await dockChat.click();
		const openList = page.getByRole('button', { name: /^Open conversations/ });
		await expect(openList).toHaveAccessibleName(`Open conversations, 1 new message from Hermie`);
		await openList.click();
		await expect(
			page.getByRole('dialog').getByRole('link', { name: /^Hermie/ })
		).toHaveAccessibleName(LABEL);
	});
});

/* ------------------------------------------------------- review shots --- */

const THEMES: ThemeMode[] = ['dark', 'light'];
const WIDTHS = [
	{ width: 390, height: 844 },
	{ width: 1280, height: 800 }
];

for (const theme of THEMES) {
	test.describe(`Stage D review shots (${theme})`, () => {
		test.skip(!SHOTS, 'Set MUSE_SHOTS=<dir> to write review screenshots.');
		test.use({ themeMode: theme });

		for (const size of WIDTHS) {
			const tag = `${theme}-${size.width}`;
			const phone = size.width < 768;

			test(`shots at ${size.width}`, async ({ page, api }) => {
				await page.setViewportSize(size);
				mockHermie(api);

				// Nav: the sidebar Chat item, or the dock on a phone.
				await gotoApp(page, '/home');
				await expect(page.getByTestId('unread-badge').filter({ visible: true })).toBeVisible();
				await page.waitForTimeout(600);
				await page.screenshot({ path: `${SHOTS}/nav-badge-${tag}.png` });

				// List: the sidebar on desktop, the sheet behind the button on a phone.
				await gotoApp(page, '/chat');
				if (phone) {
					const openList = page.getByRole('button', { name: /^Open conversations/ });
					await expect(openList).toHaveAccessibleName(LABEL);
					await page.waitForTimeout(600);
					await page.screenshot({ path: `${SHOTS}/list-button-${tag}.png` });
					await openList.click();
				}
				await expect(page.getByRole('link', { name: /^Hermie/ }).last()).toHaveAccessibleName(
					LABEL
				);
				await page.waitForTimeout(600);
				await page.screenshot({ path: `${SHOTS}/list-badge-${tag}.png` });

				// Opened: every badge gone.
				await page
					.getByRole('link', { name: /^Hermie/ })
					.last()
					.click();
				await expect(page.getByText('Three things today:')).toBeVisible();
				await expect(page.getByTestId('unread-badge')).toHaveCount(0);
				await page.waitForTimeout(600);
				await page.screenshot({ path: `${SHOTS}/cleared-${tag}.png` });
			});
		}
	});
}
