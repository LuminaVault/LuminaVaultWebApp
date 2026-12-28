/**
 * Speaking into the chat composer.
 *
 * `getUserMedia` and `MediaRecorder` are stubbed in the page rather than
 * enabling Chromium's fake-media flags, so the whole path runs for real —
 * button, recorder lifecycle, the POST to `/v1/transcribe`, and the transcript
 * landing in the composer — without the suite depending on browser launch
 * arguments.
 *
 * The stub reports `audio/mp4`, which the endpoint accepts directly. That is
 * the Safari path; Chrome's WebM output takes the decode-and-rewrite branch,
 * which is covered by unit tests against the WAV header rather than here,
 * because it needs a real audio decoder.
 */

import { expect, gotoApp, test } from './fixtures/app';

const stubMedia = () => {
	// `navigator.mediaDevices` is a getter on the prototype, so a plain
	// assignment silently does nothing and the real API keeps being called.
	Object.defineProperty(navigator, 'mediaDevices', {
		configurable: true,
		value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }
	});

	class FakeRecorder {
		mimeType: string;
		listeners: Record<string, ((event: unknown) => void)[]> = {};
		constructor(_stream: unknown, options?: { mimeType?: string }) {
			this.mimeType = options?.mimeType ?? 'audio/mp4';
		}
		addEventListener(type: string, fn: (event: unknown) => void) {
			(this.listeners[type] ||= []).push(fn);
		}
		start() {}
		stop() {
			const data = new Blob([new Uint8Array([0, 1, 2, 3])], { type: this.mimeType });
			for (const fn of this.listeners.dataavailable ?? []) fn({ data });
			for (const fn of this.listeners.stop ?? []) fn({});
		}
		static isTypeSupported() {
			return true;
		}
	}
	// @ts-expect-error - replacing a browser API for the test
	window.MediaRecorder = FakeRecorder;
};

test.describe('voice input', () => {
	// The stubs below skip the browser's own check, so the header needs its own test:
	// `microphone=()` blocks every recording before the user is even asked.
	test('the page may ask for the microphone, and nothing else', async ({ page }) => {
		const response = await page.goto('/chat');
		expect(response?.headers()['permissions-policy']).toBe(
			'geolocation=(), camera=(), microphone=(self)'
		);
	});

	test('speaking puts the transcript in the composer', async ({ page, api }) => {
		await page.addInitScript(stubMedia);
		await gotoApp(page, '/chat');

		await page.getByRole('button', { name: 'Record a message' }).click();
		// The control becomes the way to end the recording, not a second start.
		await page.getByRole('button', { name: 'Stop recording' }).click();

		await expect(page.getByRole('textbox').first()).toHaveValue(/remember the traefik router/);
		expect(api.calls.some((c) => c.method === 'POST' && c.path === '/v1/transcribe')).toBe(true);
	});

	test('a transcript is appended to what was already typed', async ({ page }) => {
		await page.addInitScript(stubMedia);
		await gotoApp(page, '/chat');

		const composer = page.getByRole('textbox').first();
		await composer.fill('note to self:');

		await page.getByRole('button', { name: 'Record a message' }).click();
		await page.getByRole('button', { name: 'Stop recording' }).click();

		// Replacing would throw away what the user had already written.
		await expect(composer).toHaveValue('note to self: remember the traefik router');
	});

	test('a refused microphone says so instead of hanging', async ({ page, api }) => {
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'mediaDevices', {
				configurable: true,
				value: {
					getUserMedia: async () => {
						throw new Error('NotAllowedError');
					}
				}
			});
			// @ts-expect-error - replacing a browser API for the test
			// oxlint-disable-next-line typescript/no-extraneous-class -- stands in for the MediaRecorder constructor, which the app only asks isTypeSupported of
			window.MediaRecorder = class {
				static isTypeSupported() {
					return true;
				}
			};
		});
		await gotoApp(page, '/chat');

		await page.getByRole('button', { name: 'Record a message' }).click();

		await expect(page.getByText(/Microphone unavailable/)).toBeVisible();
		// It must not be left stuck in a recording state it can never leave.
		await expect(page.getByRole('button', { name: 'Record a message' })).toBeVisible();
		expect(api.calls.some((c) => c.path === '/v1/transcribe')).toBe(false);
	});

	test('the button is absent where the browser cannot record', async ({ page }) => {
		await page.addInitScript(() => {
			// @ts-expect-error - removing a browser API for the test
			delete window.MediaRecorder;
		});
		await gotoApp(page, '/chat');

		// Hidden rather than shown-and-broken.
		await expect(page.getByRole('button', { name: 'Record a message' })).toHaveCount(0);
	});
});
