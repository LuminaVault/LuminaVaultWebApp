import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.js';
import {
	createOnboardingState,
	guidedStartDismissedAt,
	guidedStartSnapshot,
	type OnboardingSnapshot
} from '#lib/onboarding/onboarding-state.svelte.js';

const request = vi.fn();
const api = { request } as unknown as ApiClient;

/**
 * Stands in for the server, including its one asymmetry: the client sends
 * `guidedStartDismissed`, the server answers with `guidedStartDismissedAt`.
 */
function serve(state: OnboardingSnapshot) {
	let current: OnboardingSnapshot = { ...state };
	request.mockImplementation(
		async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
			if (path === '/v1/onboarding' && (options?.method ?? 'GET') === 'GET') return current;
			if (path === '/v1/onboarding' && options?.method === 'PATCH') {
				const { guidedStartDismissed, ...latches } = (options.body ?? {}) as Record<
					string,
					unknown
				>;
				current = { ...current, ...latches };
				if (guidedStartDismissed !== undefined) {
					current = {
						...current,
						guidedStartDismissedAt: guidedStartDismissed ? '2026-09-17T12:00:00Z' : null
					};
				}
				return current;
			}
			throw new Error(`unexpected path ${path}`);
		}
	);
	return () => current;
}

describe('OnboardingState', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('loads the snapshot into a card state', async () => {
		serve({ firstCaptureCompleted: true, firstQueryCompleted: false });

		const onboarding = createOnboardingState({ api });
		expect(onboarding.state.status).toBe('loading');

		await onboarding.load();

		expect(request).toHaveBeenCalledWith('/v1/onboarding');
		expect(onboarding.state.status).toBe('loaded');
		expect(onboarding.snapshot?.firstCaptureCompleted).toBe(true);
	});

	it('reports a failed read in the card instead of throwing', async () => {
		request.mockRejectedValue(new Error('onboarding unavailable'));

		const onboarding = createOnboardingState({ api });
		await onboarding.load();

		expect(onboarding.state).toEqual({ status: 'failed', message: 'onboarding unavailable' });
		expect(onboarding.snapshot).toBeNull();
	});

	it('keeps the loaded snapshot on screen during a silent reload', async () => {
		serve({ firstCaptureCompleted: true });
		const onboarding = createOnboardingState({ api });
		await onboarding.load();

		const silent = onboarding.load({ silent: true });
		expect(onboarding.state.status).toBe('loaded');

		await silent;
		expect(onboarding.state.status).toBe('loaded');
	});

	it('keeps the last good snapshot when a background refresh fails', async () => {
		serve({ firstCaptureCompleted: true });
		const onboarding = createOnboardingState({ api });
		await onboarding.load();

		request.mockRejectedValue(new Error('offline'));
		await onboarding.load({ silent: true });

		// A poll that missed must not take the card away mid-step.
		expect(onboarding.state.status).toBe('loaded');
		expect(onboarding.snapshot?.firstCaptureCompleted).toBe(true);
		expect(onboarding.lastError).toBe('offline');
	});

	it('patches only the fields it is given', async () => {
		serve({});
		const onboarding = createOnboardingState({ api });

		await onboarding.patch({ soulConfiguredCompleted: true });

		expect(request).toHaveBeenCalledWith('/v1/onboarding', {
			method: 'PATCH',
			body: { soulConfiguredCompleted: true }
		});
		expect(onboarding.snapshot?.soulConfiguredCompleted).toBe(true);
	});

	it('dismisses and reopens through the two-way guided-start field', async () => {
		const read = serve({});
		const onboarding = createOnboardingState({ api });
		await onboarding.load();

		await onboarding.dismissGuidedStart();
		expect(request).toHaveBeenCalledWith('/v1/onboarding', {
			method: 'PATCH',
			body: { guidedStartDismissed: true }
		});
		expect(onboarding.guidedStartDismissed).toBe(true);

		await onboarding.reopenGuidedStart();
		expect(request).toHaveBeenLastCalledWith('/v1/onboarding', {
			method: 'PATCH',
			body: { guidedStartDismissed: false }
		});
		expect(read()).toMatchObject({ guidedStartDismissedAt: null });
		expect(onboarding.guidedStartDismissed).toBe(false);
	});

	it('propagates a failed dismissal so the card can un-hide', async () => {
		serve({});
		const onboarding = createOnboardingState({ api });
		await onboarding.load();

		request.mockRejectedValue(new Error('patch refused'));

		await expect(onboarding.dismissGuidedStart()).rejects.toThrow('patch refused');
		expect(onboarding.guidedStartDismissed).toBe(false);
	});

	it('reads dismissal through the seam, tolerating a server that does not send it yet', () => {
		// `guidedStartDismissedAt` is not on the generated DTO until a later
		// slice ships it, so today every real response takes this branch.
		expect(guidedStartDismissedAt({})).toBeNull();
		expect(guidedStartDismissedAt({ guidedStartDismissedAt: null })).toBeNull();
		expect(guidedStartDismissedAt({ guidedStartDismissedAt: '2026-09-17T10:00:00Z' })).toBe(
			'2026-09-17T10:00:00Z'
		);
		// A non-timestamp is not a dismissal.
		expect(guidedStartDismissedAt({ guidedStartDismissedAt: '' })).toBeNull();
	});

	it('narrows the DTO to the three latches the wizard reads', () => {
		expect(
			guidedStartSnapshot({
				firstCaptureCompleted: true,
				firstKBCompileCompleted: undefined,
				brainConfiguredCompleted: true
			})
		).toEqual({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: false,
			firstQueryCompleted: false
		});
	});
});
