/**
 * A short list of memories to revisit, answered one at a time.
 *
 * The Home card asks for 3 and shows the first; `/today` asks for up to 10
 * and shows them all. Both answer through `optimisticReview`: the item leaves
 * at the click and comes back, in its old place, if the server says no.
 */

import { parityEndpoints } from '#lib/parity/endpoints.js';
import {
	optimisticReview,
	toastNotifier,
	withoutItem,
	type ResurfaceItem,
	type ResurfaceResponse,
	type ReviewAction,
	type ReviewApi,
	type ReviewNotifier
} from './resurface';

export interface ResurfaceQueueOptions {
	api: ReviewApi;
	/** 1–10; clamped by the endpoint builder. */
	limit: number;
	notify?: ReviewNotifier;
}

export class ResurfaceQueue {
	items = $state<ResurfaceItem[]>([]);
	status = $state<'loading' | 'loaded' | 'failed'>('loading');

	#api: ReviewApi;
	#limit: number;
	#notify: ReviewNotifier;

	constructor(options: ResurfaceQueueOptions) {
		this.#api = options.api;
		this.#limit = options.limit;
		this.#notify = options.notify ?? toastNotifier;
	}

	get current(): ResurfaceItem | null {
		return this.items[0] ?? null;
	}

	async load(): Promise<void> {
		try {
			const response = await this.#api.request<ResurfaceResponse>(
				parityEndpoints.resurface(this.#limit)
			);
			this.items = response.items ?? [];
			this.status = 'loaded';
		} catch {
			// Nothing to revisit and "could not ask" render the same on Home;
			// `/today` reads `status` to tell them apart.
			this.status = 'failed';
		}
	}

	/** True when the server took the answer. */
	async review(memoryId: string, action: ReviewAction): Promise<boolean> {
		if (!this.items.some((item) => item.memoryId === memoryId)) return false;
		const { next, restore } = withoutItem(this.items, memoryId);
		const response = await optimisticReview({
			api: this.#api,
			memoryId,
			action,
			apply: () => (this.items = next),
			rollback: () => (this.items = restore(this.items)),
			notify: this.#notify
		});
		return response !== null;
	}
}

export function createResurfaceQueue(options: ResurfaceQueueOptions): ResurfaceQueue {
	return new ResurfaceQueue(options);
}
