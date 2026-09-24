/**
 * `GET`/`PATCH /v1/onboarding` as a rune class.
 *
 * Shaped after `#lib/home/home-glance.svelte.ts`: the `ApiClient` is injected
 * rather than read off the session singleton (importing the session here would
 * drag `$env` into every test that touches onboarding), the endpoint keeps its
 * own `CardState`, and a failed read never throws at a caller.
 *
 * ## The dismissal seam
 *
 * The wizard needs `guidedStartDismissedAt`, a nullable timestamp that is the
 * only two-way field on this endpoint. It is not on the generated DTO yet —
 * it ships in a later server slice — and the generated file is not something
 * to hand-edit, because the next `npm run gen:api` would quietly delete the
 * edit and the card would silently stop hiding.
 *
 * So the read goes through one function, `guidedStartDismissedAt()`, against a
 * locally widened `OnboardingSnapshot`. When the field lands in
 * `api.d.ts`, deleting the `& { guidedStartDismissedAt?… }` widening is the
 * whole migration; the function body already reads the right key.
 */

import type { ApiClient } from '#lib/api/client.js';
import {
	failedState,
	loadedState,
	loadingState,
	type CardState
} from '#lib/dashboard/card-state.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import type { components } from '#lib/types/generated/api.js';
import type { GuidedStartSnapshot } from './guided-start-reducer';

type OnboardingStateDTO = components['schemas']['OnboardingStateDTO'];
type OnboardingPatchRequest = components['schemas']['OnboardingPatchRequest'];

/**
 * The generated DTO plus the field the server has not shipped yet. Delete the
 * intersection — not the alias — once `gen:api` produces it.
 */
export type OnboardingSnapshot = OnboardingStateDTO & {
	/** Nullable timestamp; `null`/absent means the guided card is not dismissed. */
	guidedStartDismissedAt?: string | null;
};

/**
 * The PATCH body. `guidedStartDismissed` is a boolean going out and comes back
 * as a timestamp — the seven completion flags stay one-way latches that reject
 * `false`, so nothing else here is safe to send twice.
 */
export type OnboardingPatchBody = OnboardingPatchRequest & {
	guidedStartDismissed?: boolean;
};

/**
 * The dismissal seam. One function, one call site per platform concept.
 *
 * An empty string is not a timestamp: a server that serialises "no value" as
 * `""` would otherwise read as permanently dismissed, and there is no way back
 * from a card that never renders.
 */
export function guidedStartDismissedAt(snapshot: OnboardingSnapshot | null): string | null {
	const raw = snapshot?.guidedStartDismissedAt;
	return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** Narrows the DTO to the three latches the wizard reads, absent meaning false. */
export function guidedStartSnapshot(snapshot: OnboardingSnapshot): GuidedStartSnapshot {
	return {
		firstCaptureCompleted: snapshot.firstCaptureCompleted === true,
		firstKBCompileCompleted: snapshot.firstKBCompileCompleted === true,
		firstQueryCompleted: snapshot.firstQueryCompleted === true
	};
}

export interface OnboardingStateOptions {
	api: ApiClient;
}

export class OnboardingState {
	/** `GET /v1/onboarding`. */
	state = $state<CardState<OnboardingSnapshot>>(loadingState());
	/**
	 * Why the most recent read failed, even when an older snapshot is still on
	 * screen. A poll that missed must not blank a card mid-step, but something
	 * has to be able to say the numbers are stale.
	 */
	lastError = $state<string | null>(null);

	#api: ApiClient;

	constructor(options: OnboardingStateOptions) {
		this.#api = options.api;
	}

	get snapshot(): OnboardingSnapshot | null {
		return this.state.status === 'loaded' ? this.state.value : null;
	}

	/** The three latches, or `null` while nothing has loaded. */
	get guided(): GuidedStartSnapshot | null {
		const snapshot = this.snapshot;
		return snapshot ? guidedStartSnapshot(snapshot) : null;
	}

	get guidedStartDismissed(): boolean {
		return guidedStartDismissedAt(this.snapshot) !== null;
	}

	/**
	 * `silent` skips the reset to a skeleton and keeps the last good snapshot
	 * when the read fails — the guided-start poll runs every few seconds, and
	 * a single missed request must not take the card off screen.
	 */
	async load({ silent = false }: { silent?: boolean } = {}): Promise<void> {
		if (!silent) this.state = loadingState();
		try {
			const value = await this.#api.request<OnboardingSnapshot>('/v1/onboarding');
			this.state = loadedState(value);
			this.lastError = null;
		} catch (error) {
			const message = friendlyLoadError(error);
			this.lastError = message;
			if (!silent || this.state.status !== 'loaded') this.state = failedState(message);
		}
	}

	/**
	 * Sends only the given fields and adopts the response as the new snapshot,
	 * so the server's timestamps — not the client's guess at them — are what
	 * the UI reads back.
	 *
	 * This one throws. A failed dismissal has to reach the caller, because the
	 * card hid optimistically and now has to come back and say so.
	 */
	async patch(body: OnboardingPatchBody): Promise<void> {
		const value = await this.#api.request<OnboardingSnapshot>('/v1/onboarding', {
			method: 'PATCH',
			body
		});
		this.state = loadedState(value);
		this.lastError = null;
	}

	dismissGuidedStart(): Promise<void> {
		return this.patch({ guidedStartDismissed: true });
	}

	/** Settings › "Show me around". */
	reopenGuidedStart(): Promise<void> {
		return this.patch({ guidedStartDismissed: false });
	}
}

export function createOnboardingState(options: OnboardingStateOptions): OnboardingState {
	return new OnboardingState(options);
}
