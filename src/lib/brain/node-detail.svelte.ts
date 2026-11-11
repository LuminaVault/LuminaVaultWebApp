import {
	failedState,
	loadedState,
	loadingState,
	type CardState
} from '#lib/dashboard/card-state.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';
import type { BrainNode } from './brain-api';

export type MemoryDTO = components['schemas']['MemoryDTO'];

/**
 * The detail sheet behind the tray's "Open". A memory loads its body from
 * `GET /v1/memory/{id}`; a note shows what the graph already knows. A body
 * that lands after another point was opened (or after `dispose`) is dropped.
 */
export class NodeDetail {
	open = $state(false);
	node = $state<BrainNode | null>(null);
	/** Null for anything but a memory. */
	memory = $state<CardState<MemoryDTO> | null>(null);

	private seq = 0;
	private controller: AbortController | null = null;

	async show(node: BrainNode): Promise<void> {
		this.abandon();
		const mine = this.seq;
		this.node = node;
		this.open = true;
		if (node.kind !== 'memory') {
			this.memory = null;
			return;
		}
		this.memory = loadingState();
		const controller = new AbortController();
		this.controller = controller;
		try {
			// The id as the graph has it; the server accepts either case. The
			// graph spans every vault and the server looks a memory up in the
			// vault the request names, so it names the memory's own.
			const value = await session.api.request<MemoryDTO>(
				`/v1/memory/${encodeURIComponent(node.id)}`,
				{
					signal: controller.signal,
					headers: node.vaultID ? { 'X-Vault-ID': node.vaultID } : undefined
				}
			);
			if (mine === this.seq) this.memory = loadedState(value);
		} catch (error) {
			if (mine === this.seq) this.memory = failedState(friendlyLoadError(error));
		}
	}

	dispose(): void {
		this.abandon();
		this.open = false;
	}

	private abandon(): void {
		this.seq++;
		this.controller?.abort();
		this.controller = null;
	}
}
