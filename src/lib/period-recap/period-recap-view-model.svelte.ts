import { parityEndpoints } from '#lib/parity/endpoints.js';
import { session } from '#lib/stores/session.svelte.js';
import type { PeriodRecap, RecapRequest } from './period-recap.js';

/** How long to wait before asking again for a themes card still being written. */
export const THEMES_RETRY_MS = 6000;

const thisYear = new Date().getFullYear();

/**
 * Loads one recap. A `pending` themes card is asked for once more after a
 * short wait; only the themes card is replaced, so a playing deck keeps its
 * place.
 */
export class PeriodRecapViewModel {
	request = $state<RecapRequest>({ period: 'year', year: thisYear });
	recap = $state<PeriodRecap | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);

	readonly #wait: (ms: number) => Promise<void>;
	#generation = 0;

	constructor(
		wait: (ms: number) => Promise<void> = (ms) =>
			new Promise((r) => {
				setTimeout(r, ms);
			})
	) {
		this.#wait = wait;
	}

	async load(request: RecapRequest = this.request): Promise<void> {
		const generation = ++this.#generation;
		this.request = request;
		this.loading = true;
		this.error = null;
		try {
			const recap = await session.api.request<PeriodRecap>(parityEndpoints.periodRecap(request));
			if (generation !== this.#generation) return;
			this.recap = recap;
			if (recap.themes?.status === 'pending') void this.#refreshThemes(generation);
		} catch (caught) {
			if (generation !== this.#generation) return;
			this.recap = null;
			this.error = caught instanceof Error ? caught.message : 'Your recap could not be loaded.';
		} finally {
			if (generation === this.#generation) this.loading = false;
		}
	}

	async #refreshThemes(generation: number): Promise<void> {
		await this.#wait(THEMES_RETRY_MS);
		if (generation !== this.#generation) return;
		try {
			const fresh = await session.api.request<PeriodRecap>(
				parityEndpoints.periodRecap(this.request)
			);
			if (generation !== this.#generation || !this.recap || !fresh.themes) return;
			this.recap = { ...this.recap, themes: fresh.themes };
		} catch {
			// The counted fallback sentence is already showing.
		}
	}
}
