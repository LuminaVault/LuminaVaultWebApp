import {
	failedState,
	loadedState,
	loadingState,
	type CardState
} from '#lib/dashboard/card-state.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type MemoryGraphResponse = components['schemas']['MemoryGraphResponse'];
export type MemoryGraphNode = components['schemas']['MemoryGraphNodeDTO'];
export type MemoryGraphEdge = components['schemas']['MemoryGraphEdgeDTO'];
export type MemoryDTO = components['schemas']['MemoryDTO'];
export type MemoryFacetsResponse = components['schemas']['MemoryFacetsResponse'];

export type BrainGraphFilters = {
	provider?: string;
	model?: string;
	source?: string;
	createdAfter?: string;
	createdBefore?: string;
};

/** HER-235 3D viz — fetches the derived second-brain graph for the /brain route. */
export class BrainGraphViewModel {
	graph = $state<CardState<MemoryGraphResponse>>(loadingState());
	facets = $state<CardState<MemoryFacetsResponse>>(loadingState());

	// Open-on-click drawer state.
	detailOpen = $state(false);
	detailNode = $state<MemoryGraphNode | null>(null);
	detail = $state<CardState<MemoryDTO> | null>(null);

	async load(
		opts: { limit?: number; maxEdgesPerNode?: number; filters?: BrainGraphFilters } = {}
	): Promise<void> {
		this.graph = loadingState();
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local query builder, stringified into the request URL below and then dropped.
		const params = new URLSearchParams({
			limit: String(opts.limit ?? 800),
			maxEdgesPerNode: String(opts.maxEdgesPerNode ?? 8)
		});
		const filters = opts.filters ?? {};
		if (filters.provider) params.set('provider', filters.provider);
		if (filters.model) params.set('model', filters.model);
		if (filters.source) params.set('source', filters.source);
		if (filters.createdAfter) params.set('createdAfter', filters.createdAfter);
		if (filters.createdBefore) params.set('createdBefore', filters.createdBefore);
		try {
			const value = await session.api.request<MemoryGraphResponse>(`/v1/memory/graph?${params}`);
			this.graph = loadedState(value);
		} catch (error) {
			this.graph = failedState(friendlyLoadError(error));
		}
	}

	async loadFacets(): Promise<void> {
		this.facets = loadingState();
		try {
			this.facets = loadedState(
				await session.api.request<MemoryFacetsResponse>('/v1/memory/facets')
			);
		} catch (error) {
			this.facets = failedState(friendlyLoadError(error));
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
