import { describe, expect, it, vi } from 'vitest';
import { InstallApp, installWay, type BeforeInstallPromptEvent } from './install-app.svelte';

const UA = {
	chrome:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
	edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36 Edg/149.0.0.0',
	safari:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
	firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:150.0) Gecko/20100101 Firefox/150.0',
	iphone:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
	android:
		'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36'
};

describe('installWay', () => {
	it.each([
		['Chrome', UA.chrome, 0, 'browser-menu'],
		['Edge', UA.edge, 0, 'browser-menu'],
		['Safari on a Mac', UA.safari, 0, 'safari'],
		['Safari on an iPad, which says it is a Mac', UA.safari, 5, 'use-computer'],
		['Safari on an iPhone', UA.iphone, 5, 'use-computer'],
		['Chrome on Android', UA.android, 5, 'use-computer'],
		['Firefox', UA.firefox, 0, 'unsupported']
	])('%s', (_name, userAgent, touch, way) => {
		expect(installWay(userAgent, touch)).toBe(way);
	});
});

/** A window with its own events and a display mode the test can switch. */
function fakeWindow(userAgent = UA.chrome, installed = false) {
	const mode = Object.assign(new EventTarget(), { matches: installed });
	const target = Object.assign(new EventTarget(), {
		navigator: { userAgent, maxTouchPoints: 0 },
		matchMedia: () => mode
	});
	return { target: target as unknown as Window, mode };
}

function promptEvent(outcome: 'accepted' | 'dismissed') {
	return Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
		prompt: vi.fn(async () => {}),
		userChoice: Promise.resolve({ outcome })
	}) satisfies BeforeInstallPromptEvent;
}

describe('InstallApp', () => {
	it('offers the button once the browser hands over its prompt, and spends it once', async () => {
		const app = new InstallApp();
		const { target } = fakeWindow();
		app.start(target);
		expect(app.way).toBe('browser-menu');

		const event = promptEvent('dismissed');
		target.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(true);
		expect(app.way).toBe('button');

		await app.install();
		await app.install();
		expect(event.prompt).toHaveBeenCalledTimes(1);
		expect(app.way).toBe('browser-menu');
		expect(app.justInstalled).toBe(false);
	});

	it('sends a phone to the computer even when its browser offers a prompt', () => {
		const app = new InstallApp();
		const { target } = fakeWindow(UA.android);
		app.start(target);
		target.dispatchEvent(promptEvent('accepted'));
		expect(app.way).toBe('use-computer');
	});

	it('says so in the tab the app was installed from', () => {
		const app = new InstallApp();
		const { target } = fakeWindow();
		app.start(target);
		target.dispatchEvent(promptEvent('accepted'));
		target.dispatchEvent(new Event('appinstalled'));
		expect(app.justInstalled).toBe(true);
		expect(app.way).not.toBe('button');
		expect(app.runningInstalled).toBe(false);
	});

	it('knows when it runs installed, including a tab moved into its own window', () => {
		const inApp = new InstallApp();
		inApp.start(fakeWindow(UA.chrome, true).target);
		expect(inApp.runningInstalled).toBe(true);

		const tab = new InstallApp();
		const { target, mode } = fakeWindow();
		tab.start(target);
		expect(tab.runningInstalled).toBe(false);
		mode.matches = true;
		mode.dispatchEvent(new Event('change'));
		expect(tab.runningInstalled).toBe(true);
	});

	it('stops listening when told to', () => {
		const app = new InstallApp();
		const { target } = fakeWindow();
		app.start(target)();
		target.dispatchEvent(promptEvent('accepted'));
		expect(app.way).toBe('browser-menu');
	});
});
