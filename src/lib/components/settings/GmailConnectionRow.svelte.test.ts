/**
 * The Gmail row against a scripted API: status, connect (hands Google's URL
 * to `navigate` with our tagged `returnTo`), a refused connect, disconnect,
 * and the consent screen's unticked Gmail box.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { RequestOptions } from '#lib/api/client.js';
import GmailConnectionRow from './GmailConnectionRow.svelte';

const { toastError, toastSuccess } = vi.hoisted(() => ({
	toastError: vi.fn(),
	toastSuccess: vi.fn()
}));
vi.mock('svelte-sonner', () => ({ toast: { error: toastError, success: toastSuccess } }));

/** A value to answer with, or an `Error` to throw. */
type Reply = unknown;

function api(script: Record<string, Reply[]>) {
	const calls: { path: string; options?: RequestOptions }[] = [];
	return {
		calls,
		async request<T>(path: string, options?: RequestOptions): Promise<T> {
			calls.push({ path, options });
			const key = path.split('?')[0];
			const queue = script[key] ?? [];
			const value = queue.length > 1 ? queue.shift() : queue[0];
			if (value instanceof Error) throw value;
			return value as T;
		}
	};
}

const off = { connected: false, needsReauth: false, calendarConnected: true };
const on = { ...off, connected: true, accountEmail: 'ada@example.com' };
const RETURN = 'https://app.test/settings/connections?google=gmail';

afterEach(() => {
	toastError.mockReset();
	toastSuccess.mockReset();
});

describe('GmailConnectionRow', () => {
	it('connects through Google and comes back here', async () => {
		const fake = api({
			'/v1/mail/gmail/status': [off],
			'/v1/mail/gmail/connect': [{ authorizeURL: 'https://accounts.google.com/consent' }]
		});
		const navigate = vi.fn();
		const screen = render(GmailConnectionRow, { api: fake, returnTo: () => RETURN, navigate });

		await expect.element(screen.getByText('Not connected.')).toBeVisible();
		await expect.element(screen.getByText(/never message bodies/)).toBeVisible();
		await screen.getByRole('button', { name: 'Connect Gmail' }).click();

		await vi.waitFor(() =>
			expect(navigate).toHaveBeenCalledWith('https://accounts.google.com/consent')
		);
		expect(fake.calls[1]).toEqual({
			path: `/v1/mail/gmail/connect?returnTo=${encodeURIComponent(RETURN)}`,
			options: { method: 'POST' }
		});
	});

	it('explains a server without Google sign-in', async () => {
		const fake = api({
			'/v1/mail/gmail/status': [off],
			'/v1/mail/gmail/connect': [
				Object.assign(new Error('503'), {
					kind: 'httpError',
					statusCode: 503,
					data: new Uint8Array()
				})
			]
		});
		const navigate = vi.fn();
		const screen = render(GmailConnectionRow, { api: fake, returnTo: () => RETURN, navigate });

		const button = screen.getByRole('button', { name: 'Connect Gmail' });
		await button.click();

		await vi.waitFor(() =>
			expect(toastError).toHaveBeenCalledWith('Gmail is not available on this server yet.')
		);
		expect(navigate).not.toHaveBeenCalled();
		await expect.element(button).toBeEnabled();
	});

	it('disconnects, keeping Calendar, and tells the page', async () => {
		const fake = api({
			'/v1/mail/gmail/status': [on, off],
			'/v1/mail/gmail/disconnect': [undefined]
		});
		const onChange = vi.fn();
		const screen = render(GmailConnectionRow, { api: fake, returnTo: () => RETURN, onChange });

		await expect.element(screen.getByText('Connected as ada@example.com')).toBeVisible();
		await expect
			.element(screen.getByText('Disconnecting keeps Google Calendar connected.'))
			.toBeVisible();
		await screen.getByRole('button', { name: 'Disconnect' }).click();

		await expect.element(screen.getByText('Not connected.')).toBeVisible();
		expect(fake.calls.map((c) => c.path)).toContain('/v1/mail/gmail/disconnect');
		expect(toastSuccess).toHaveBeenCalledWith('Gmail disconnected.');
		expect(onChange).toHaveBeenCalledOnce();
	});

	it('offers a reconnect when Google revoked the grant', async () => {
		const fake = api({ '/v1/mail/gmail/status': [{ ...off, needsReauth: true }] });
		const screen = render(GmailConnectionRow, { api: fake, returnTo: () => RETURN });
		await expect.element(screen.getByRole('button', { name: 'Reconnect Gmail' })).toBeVisible();
	});

	it('notices a Google ok that did not include Gmail', async () => {
		const fake = api({ '/v1/mail/gmail/status': [off] });
		const screen = render(GmailConnectionRow, {
			api: fake,
			returnTo: () => RETURN,
			justConnected: true
		});
		await expect.element(screen.getByRole('alert')).toHaveTextContent(/tick the Gmail box/);
	});
});
