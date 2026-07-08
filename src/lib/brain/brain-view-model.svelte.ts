import { failedState, loadedState, loadingState, type CardState } from '$lib/dashboard/card-state';
import { friendlyLoadError } from '$lib/dashboard/format';
import { session } from '$lib/stores/session.svelte';
import type { components } from '$lib/types/generated/api';

export type MemoryGraphResponse = components['schemas']['MemoryGraphResponse'];
export type MemoryGraphNode = components['schemas']['MemoryGraphNodeDTO'];
export type MemoryGraphEdge = components['schemas']['MemoryGraphEdgeDTO'];
export type MemoryDTO = components['schemas']['MemoryDTO'];

/** HER-235 3D viz — fetches the derived second-brain graph for the /brain route. */
export class BrainGraphViewModel {
	graph = $state<CardState<MemoryGraphResponse>>(loadingState());

	// Open-on-click drawer state.
	detailOpen = $state(false);
	detailNode = $state<MemoryGraphNode | null>(null);
	detail = $state<CardState<MemoryDTO> | null>(null);

	async load(opts: { limit?: number; maxEdgesPerNode?: number } = {}): Promise<void> {
		this.graph = loadingState();
		const params = new URLSearchParams({
			limit: String(opts.limit ?? 800),
			maxEdgesPerNode: String(opts.maxEdgesPerNode ?? 8)
		});
		try {
			const value = await session.api.request<MemoryGraphResponse>(`/v1/memory/graph?${params}`);
			this.graph = loadedState(value);
		} catch (error) {
			this.graph = failedState(friendlyLoadError(error));
		}
	}

	/** Opens the drawer for a clicked node. Memory nodes fetch full content;
	 * other kinds show the node summary only. */
	async openNode(node: MemoryGraphNode): Promise<void> {
		this.detailNode = node;
		this.detailOpen = true;
		if (node.kind !== 'memory') {
			this.detail = null;
			return;
		}
		this.detail = loadingState();
		try {
			const value = await session.api.request<MemoryDTO>(`/v1/memory/${node.id}`);
			this.detail = loadedState(value);
		} catch (error) {
			this.detail = failedState(friendlyLoadError(error));
		}
	}

	closeDetail(): void {
		this.detailOpen = false;
	}
}
