/**
 * ExportVaultButton owns the whole "download the vault as a ZIP" interaction
 * end to end — the in-flight flag, the call, and both toasts. Unlike
 * `src/lib/vault/export.svelte.test.ts` (a plain module borrowing the
 * `.svelte.test.ts` suffix as this project's "run against a real DOM"
 * selector), this file tests an actual Svelte component, which is the
 * ordinary reason for that suffix.
 *
 * The component's own call to `downloadVaultExport` and its toasts are
 * mocked — everything about *those* seams (the endpoint, the object-URL
 * lifecycle) is already covered by `export.svelte.test.ts`. What is not
 * covered anywhere else, and what this file exists to verify, is the
 * component's own behaviour: the button's real disabled attribute and real
 * label swapping to "Preparing…" while a call is in flight, and that it
 * recovers — enabled, correct label, correct toast — on both the success
 * and the failure path.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ExportVaultButton from './ExportVaultButton.svelte';

// `ExportVaultButton` pulls in `session.svelte.ts`, which pulls in the
// telemetry module, which reads dynamic `$app/env/public`. Outside an actual
// SvelteKit page load that module expects SvelteKit's dev client to have
// already set `globalThis.__sveltekit_dev.env` (normally injected by the
// dev server's HTML response) — Vitest's browser harness serves its own
// page, so nothing sets it, and importing the component throws before any
// test runs. This stands in for that injection; PostHog reads
// `PUBLIC_POSTHOG_KEY`/`PUBLIC_POSTHOG_HOST` off it and no-ops when absent
// (see `posthog.ts`), so an empty object is enough to make telemetry inert
// rather than to fake anything this test cares about.
vi.hoisted(() => {
	(globalThis as { __sveltekit_dev?: { env: Record<string, string> } }).__sveltekit_dev = {
		env: {}
	};
});

const { downloadVaultExport } = vi.hoisted(() => ({ downloadVaultExport: vi.fn() }));
vi.mock('#lib/vault/export.js', () => ({ downloadVaultExport }));

const { toastSuccess, toastError } = vi.hoisted(() => ({
	toastSuccess: vi.fn(),
	toastError: vi.fn()
}));
vi.mock('svelte-sonner', () => ({ toast: { success: toastSuccess, error: toastError } }));

/** A promise this test settles by hand, so it can inspect mid-flight DOM state. */
function deferred(): {
	promise: Promise<void>;
	resolve: () => void;
	reject: (error: Error) => void;
} {
	let resolve!: () => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe('ExportVaultButton', () => {
	afterEach(() => {
		downloadVaultExport.mockReset();
		toastSuccess.mockReset();
		toastError.mockReset();
	});

	it('disables itself and swaps its label while exporting, then recovers on success', async () => {
		const gate = deferred();
		downloadVaultExport.mockReturnValue(gate.promise);

		const screen = render(ExportVaultButton, { label: 'Export vault' });
		const button = screen.getByRole('button');
		await expect.element(button).toHaveTextContent('Export vault');
		await expect.element(button).toBeEnabled();

		// A real user-event click, not a synthetic dispatch — the same click
		// that fires the component's async handler and, synchronously ahead of
		// any await, flips `exporting`. Awaiting resolves once the click itself
		// has been dispatched, not once the (still-gated) handler settles.
		await button.click();

		// Read the state genuinely off the rendered DOM: if the component ever
		// stopped disabling the button, or stopped swapping the label, this
		// would keep polling and time out rather than pass by construction.
		await expect.element(button).toBeDisabled();
		await expect.element(button).toHaveTextContent('Preparing…');
		expect(toastSuccess).not.toHaveBeenCalled();

		gate.resolve();

		await expect.element(button).toBeEnabled();
		await expect.element(button).toHaveTextContent('Export vault');
		expect(downloadVaultExport).toHaveBeenCalledTimes(1);
		expect(toastSuccess).toHaveBeenCalledWith('Export started.');
		expect(toastError).not.toHaveBeenCalled();
	});

	it('shows the formatted error and re-enables the button when the export fails', async () => {
		const gate = deferred();
		downloadVaultExport.mockReturnValue(gate.promise);

		const screen = render(ExportVaultButton, { label: 'Export vault' });
		const button = screen.getByRole('button');

		await button.click();
		await expect.element(button).toBeDisabled();

		// session.formatError is the real implementation (not mocked): for an
		// Error instance it returns error.message, so the toast text below
		// only appears if the component actually threaded the real error
		// through session.formatError rather than, say, a hardcoded string.
		gate.reject(new Error('network down'));

		await expect.element(button).toBeEnabled();
		await expect.element(button).toHaveTextContent('Export vault');
		expect(toastError).toHaveBeenCalledWith('network down');
		expect(toastSuccess).not.toHaveBeenCalled();
	});
});
