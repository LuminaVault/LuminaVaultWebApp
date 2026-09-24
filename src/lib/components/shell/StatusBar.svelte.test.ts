/**
 * When the status bar speaks, and what it says.
 *
 * The rule it exists to keep: it is absent unless something is true. A bar that
 * is always on screen saying "Online" is chrome with no information in it, and
 * once people learn to ignore it, the one time it matters is also ignored.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StatusBar from './StatusBar.svelte';
import { connection, shellActivity } from '#lib/shell/status.svelte.js';

beforeEach(() => {
	shellActivity.clear();
	connection.sync(true);
});

afterEach(() => {
	shellActivity.clear();
	connection.sync(true);
});

describe('StatusBar', () => {
	it('says nothing when there is nothing to say', async () => {
		const screen = render(StatusBar);
		expect(screen.container.querySelector('[role="status"]')).toBeNull();
	});

	it('names a single working agent in the singular', async () => {
		shellActivity.begin({ runID: 'r1', conversationID: 'c1', startedAt: 0 });
		const screen = render(StatusBar);
		await expect.element(screen.getByText('Agent working')).toBeInTheDocument();
	});

	it('counts them once there is more than one', async () => {
		shellActivity.begin({ runID: 'r1', conversationID: 'c1', startedAt: 0 });
		shellActivity.begin({ runID: 'r2', conversationID: 'c2', startedAt: 0 });
		const screen = render(StatusBar);
		await expect.element(screen.getByText('2 agents working')).toBeInTheDocument();
	});

	// The point of the bar: the run outlives the page you started it on, so the
	// way back to it has to be a link.
	it('offers a way back to the run', async () => {
		shellActivity.begin({ runID: 'r1', conversationID: 'c1', startedAt: 0 });
		const screen = render(StatusBar);
		await expect.element(screen.getByRole('link')).toHaveAttribute('href', '/chat');
	});

	// Driven through a real `offline` event rather than by setting the store:
	// the component seeds itself from `navigator.onLine` on mount, so anything
	// set beforehand is legitimately overwritten. This is the path that runs in
	// a browser that actually loses its connection.
	it('reports being offline', async () => {
		const screen = render(StatusBar);
		window.dispatchEvent(new Event('offline'));
		await expect.element(screen.getByText(/Offline/)).toBeInTheDocument();
	});

	it('reports both at once', async () => {
		shellActivity.begin({ runID: 'r1', conversationID: 'c1', startedAt: 0 });
		const screen = render(StatusBar);
		window.dispatchEvent(new Event('offline'));

		await expect.element(screen.getByText(/Offline/)).toBeInTheDocument();
		await expect.element(screen.getByText('Agent working')).toBeInTheDocument();
	});

	it('comes back when the connection does', async () => {
		const screen = render(StatusBar);
		window.dispatchEvent(new Event('offline'));
		await expect.element(screen.getByText(/Offline/)).toBeInTheDocument();

		window.dispatchEvent(new Event('online'));
		await expect.element(screen.getByText(/Offline/)).not.toBeInTheDocument();
	});

	// Live state, announced without stealing focus or interrupting.
	it('announces politely rather than assertively', async () => {
		shellActivity.begin({ runID: 'r1', conversationID: 'c1', startedAt: 0 });
		const screen = render(StatusBar);
		expect(screen.container.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe(
			'polite'
		);
	});

	it('goes away again when the run ends', async () => {
		shellActivity.begin({ runID: 'r1', conversationID: 'c1', startedAt: 0 });
		const screen = render(StatusBar);
		await expect.element(screen.getByText('Agent working')).toBeInTheDocument();

		shellActivity.end('r1');
		await expect.element(screen.getByText('Agent working')).not.toBeInTheDocument();
	});
});
