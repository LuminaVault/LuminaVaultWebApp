/**
 * `SpeakButton` owns the whole life of a spoken reply — the request, the
 * playing state, stopping, and both failure paths.
 *
 * `speak` resolves when playback *finishes*, not when the request returns, so
 * the button has to stay in its playing state for the duration and recover
 * afterwards. The failure worth guarding against is a button stuck on
 * "Loading…" or "Stop" forever after an error, which leaves no way to try
 * again.
 *
 * `#lib/voice/speak.js` is mocked: the endpoint, the object-URL lifecycle and the
 * single-player rule are that module's concern, and are not what this file is
 * about. Follows `ExportVaultButton.svelte.test.ts`.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SpeakButton from './SpeakButton.svelte';

vi.hoisted(() => {
	(globalThis as { __sveltekit_dev?: { env: Record<string, string> } }).__sveltekit_dev = {
		env: {}
	};
});

const { speak, stopSpeaking } = vi.hoisted(() => ({ speak: vi.fn(), stopSpeaking: vi.fn() }));
vi.mock('#lib/voice/speak.js', () => ({ speak, stopSpeaking }));

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock('svelte-sonner', () => ({ toast: { error: toastError } }));

/** A promise this test settles by hand, to inspect mid-playback state. */
function deferred() {
	let resolve!: () => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

afterEach(() => {
	speak.mockReset();
	stopSpeaking.mockReset();
	toastError.mockReset();
});

describe('SpeakButton', () => {
	it('stays in its playing state for the whole reply, then recovers', async () => {
		const gate = deferred();
		speak.mockReturnValue(gate.promise);

		const screen = render(SpeakButton, { text: 'the migration write-up' });
		const button = screen.getByRole('button');
		await expect.element(button).toHaveTextContent('Listen');

		await button.click();

		// Read off the DOM: if the component stopped tracking playback this would
		// time out rather than pass by construction.
		await expect.element(button).toHaveTextContent('Stop');
		expect(speak).toHaveBeenCalledWith('the migration write-up');

		gate.resolve();

		await expect.element(button).toHaveTextContent('Listen');
		expect(toastError).not.toHaveBeenCalled();
	});

	it('stops playback on a second click', async () => {
		speak.mockReturnValue(deferred().promise);

		const screen = render(SpeakButton, { text: 'something long' });
		const button = screen.getByRole('button');

		await button.click();
		await expect.element(button).toHaveTextContent('Stop');

		await button.click();

		expect(stopSpeaking).toHaveBeenCalled();
		await expect.element(button).toHaveTextContent('Listen');
	});

	it('recovers and explains itself when playback fails', async () => {
		// The autoplay-policy case: the request succeeded, the audio never played.
		speak.mockRejectedValue(new Error('That audio could not be played.'));

		const screen = render(SpeakButton, { text: 'anything' });
		const button = screen.getByRole('button');
		await button.click();

		await expect.element(button).toHaveTextContent('Listen');
		await expect.element(button).toBeEnabled();
		expect(toastError).toHaveBeenCalledWith('That audio could not be played.');
	});

	it('offers nothing to play when there is no text', async () => {
		const screen = render(SpeakButton, { text: '   ' });
		await expect.element(screen.getByRole('button')).toBeDisabled();
		expect(speak).not.toHaveBeenCalled();
	});
});
