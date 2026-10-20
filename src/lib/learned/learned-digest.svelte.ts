/**
 * The "What I learned this week" digest as live state: both groups, and an
 * optimistic keep/forget on each item.
 *
 * Owned by `/today`, which passes it to `LearnedThisWeek`. The Home row only
 * needs the count and reads the endpoint itself, so it never pulls in this
 * module or the toast.
 */

import { toast } from 'svelte-sonner';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import {
	decideMemory,
	decideSoulChange,
	optimisticDecision,
	withoutId,
	type LearnedApi,
	type LearnedDecision,
	type LearnedDigest,
	type LearnedMemory,
	type LearnedNotifier,
	type LearnedSoulChange
} from './learned';

export const toastNotifier: LearnedNotifier = {
	success: (message) => void toast.success(message),
	error: (message, description) => void toast.error(message, description ? { description } : {})
};

export interface LearnedDigestOptions {
	api: LearnedApi;
	notify?: LearnedNotifier;
}

export class LearnedDigestState {
	soulChanges = $state<LearnedSoulChange[]>([]);
	memories = $state<LearnedMemory[]>([]);
	since = $state<string | null>(null);
	until = $state<string | null>(null);
	status = $state<'loading' | 'loaded' | 'failed'>('loading');

	#api: LearnedApi;
	#notify: LearnedNotifier;

	constructor(options: LearnedDigestOptions) {
		this.#api = options.api;
		this.#notify = options.notify ?? toastNotifier;
	}

	get count(): number {
		return this.soulChanges.length + this.memories.length;
	}

	async load(): Promise<void> {
		try {
			const digest = await this.#api.request<LearnedDigest>(parityEndpoints.learned());
			this.soulChanges = digest.soulChanges ?? [];
			this.memories = digest.memories ?? [];
			this.since = digest.since;
			this.until = digest.until;
			this.status = 'loaded';
		} catch {
			// Keep whatever was showing on a failed background refresh.
			if (this.status !== 'loaded') this.status = 'failed';
		}
	}

	/** True when the server took the answer. */
	async decideSoulChange(id: string, decision: LearnedDecision): Promise<boolean> {
		if (!this.soulChanges.some((item) => item.id === id)) return false;
		const { next, restore } = withoutId(this.soulChanges, id);
		return optimisticDecision({
			decision,
			apply: () => (this.soulChanges = next),
			rollback: () => (this.soulChanges = restore(this.soulChanges)),
			send: () => decideSoulChange(this.#api, id, decision),
			notify: this.#notify
		});
	}

	/** True when the server took the answer. */
	async decideMemory(id: string, decision: LearnedDecision): Promise<boolean> {
		if (!this.memories.some((item) => item.id === id)) return false;
		const { next, restore } = withoutId(this.memories, id);
		return optimisticDecision({
			decision,
			apply: () => (this.memories = next),
			rollback: () => (this.memories = restore(this.memories)),
			send: () => decideMemory(this.#api, id, decision),
			notify: this.#notify
		});
	}
}

export function createLearnedDigest(options: LearnedDigestOptions): LearnedDigestState {
	return new LearnedDigestState(options);
}
