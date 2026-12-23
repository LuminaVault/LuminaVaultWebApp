/** The Connections page: a disconnect also shows in the Status list at the top. */
import { beforeEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

const { request, page } = vi.hoisted(() => ({
	request: vi.fn<(path: string) => Promise<unknown>>(),
	page: { url: new URL('https://app.test/settings/connections'), state: {} }
}));
vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request } } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({ page }));
vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import ConnectionsPage from './+page.svelte';

let calendar: boolean;
let gmail: boolean;

beforeEach(() => {
	calendar = true;
	gmail = true;
	request.mockReset();
	request.mockImplementation(async (path) => {
		if (path.startsWith('/v1/me/connections/events')) return { events: [] };
		if (path === '/v1/me/connections') {
			const row = (id: string, on: boolean) => ({
				id,
				kind: 'calendar',
				title: `Google ${id}`,
				health: on ? 'connected' : 'needs_setup',
				statusDetail: `${id} ${on ? 'linked' : 'unlinked'}`
			});
			return { connections: [row('calendar', calendar), row('gmail', gmail)] };
		}
		if (path === '/v1/calendar/disconnect') calendar = false;
		if (path === '/v1/mail/gmail/disconnect') gmail = false;
		if (path === '/v1/calendar/status') return { connected: calendar, needsReauth: false };
		if (path === '/v1/mail/gmail/status') return { connected: gmail, needsReauth: false };
		return {};
	});
});

it('updates the Status list after Calendar is disconnected', async () => {
	const screen = await render(ConnectionsPage);
	await expect.element(screen.getByText('calendar linked', { exact: true })).toBeVisible();
	await screen.getByRole('button', { name: 'Disconnect' }).first().click();
	await expect.element(screen.getByText('calendar unlinked', { exact: true })).toBeVisible();
	await expect.element(screen.getByText('gmail linked', { exact: true })).toBeVisible();
});

it('updates the Status list after Gmail is disconnected', async () => {
	const screen = await render(ConnectionsPage);
	await expect.element(screen.getByText('gmail linked', { exact: true })).toBeVisible();
	await screen.getByTestId('gmail-row').getByRole('button', { name: 'Disconnect' }).click();
	await expect.element(screen.getByText('gmail unlinked', { exact: true })).toBeVisible();
});
