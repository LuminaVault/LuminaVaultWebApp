import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type KnowledgeEvidence = components['schemas']['KnowledgeEvidenceDTO'];
export type KnowledgeNode = components['schemas']['KnowledgeNodeDTO'];
export type KnowledgeEdge = components['schemas']['KnowledgeEdgeDTO'];
export type KnowledgeGraph = components['schemas']['KnowledgeGraphResponse'];
export type ReasoningResult = components['schemas']['ReasoningQueryResponse'];
export type ConnectionExplanation = components['schemas']['ConnectionExplanationResponse'];
type ReasoningStreamEvent = components['schemas']['ReasoningStreamEventDTO'];

export class KnowledgeWorkbenchViewModel {
	graph = $state<KnowledgeGraph | null>(null);
	query = $state('');
	result = $state<ReasoningResult | null>(null);
	explanation = $state<ConnectionExplanation | null>(null);
	selectedPathID = $state<string | null>(null);
	selectedNodeIDs = $state<string[]>([]);
	loading = $state(false);
	error = $state<string | null>(null);

	async load(): Promise<void> {
		try {
			this.graph = await session.api.request<KnowledgeGraph>(
				'/v1/knowledge/graph?limit=800&minimumConfidence=0.5'
			);
		} catch (error) {
			// Knowledge extraction is feature-gated; the legacy graph stays usable.
			this.error = error instanceof Error ? error.message : 'Knowledge graph unavailable';
		}
	}

	async reason(): Promise<void> {
		const query = this.query.trim();
		if (!query || this.loading) return;
		this.loading = true;
		this.error = null;
		this.explanation = null;
		this.result = null;
		this.selectedPathID = null;
		try {
			await session.api.requestStream('/v1/knowledge/reason/stream', {
				method: 'POST',
				body: { query, maxDepth: 4, limit: 400 },
				onEvent: (data) => this.consumeReasoningEvent(data)
			});
		} catch (error) {
			this.error = error instanceof Error ? error.message : 'Reasoning query failed';
		} finally {
			this.loading = false;
		}
	}

	selectPath(pathID: string | null): void {
		this.selectedPathID = pathID;
	}

	async selectNode(nodeID: string): Promise<boolean> {
		if (this.selectedNodeIDs.length !== 1 || this.selectedNodeIDs[0] === nodeID) {
			this.selectedNodeIDs = this.selectedNodeIDs[0] === nodeID ? [] : [nodeID];
			this.explanation = null;
			this.selectedPathID = null;
			return false;
		}
		this.selectedNodeIDs = [this.selectedNodeIDs[0], nodeID];
		await this.explainNodes(this.selectedNodeIDs[0], nodeID);
		return this.explanation !== null;
	}

	clearNodeSelection(): void {
		this.selectedNodeIDs = [];
		this.explanation = null;
		this.selectedPathID = null;
	}

	// The five `Set`s in the getters below are all lookup indexes built from
	// `$state` arrays on each read and thrown away again — they are derived
	// values, not state, and the graph renderer reads them on every frame, so a
	// reactive `SvelteSet` would allocate signals in a hot path for no benefit.
	// `svelte/prefer-svelte-reactivity` reports every `new Set` inside an
	// exported declaration in a `.svelte.ts` file regardless of that, hence the
	// per-site disables.
	get selectedNodes(): KnowledgeNode[] {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local membership index over `selectedNodeIDs`; discarded on return.
		const selected = new Set(this.selectedNodeIDs);
		return this.graph?.nodes.filter((node) => selected.has(node.id)) ?? [];
	}

	get highlightedKnowledgeNodeIDs(): Set<string> {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Derived on every read from `$state`; the caller only iterates it.
		const ids = new Set(this.selectedNodeIDs);
		for (const path of this.visiblePaths) {
			for (const node of path.nodes) ids.add(node.id);
		}
		return ids;
	}

	get highlightedKnowledgeEdgeIDs(): Set<string> {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Derived on every read from `$state`; the caller only iterates it.
		const ids = new Set<string>();
		for (const path of this.visiblePaths) {
			for (const edge of path.edges) ids.add(edge.id);
		}
		return ids;
	}

	private get visiblePaths() {
		const paths = this.explanation?.paths ?? this.result?.paths ?? [];
		return this.selectedPathID ? paths.filter((path) => path.id === this.selectedPathID) : paths;
	}

	get highlightedMemoryIDs(): Set<string> {
		const result = this.result;
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Empty result for a derived index; nothing mutates or observes it.
		if (!result) return new Set();
		const selectedPaths = this.selectedPathID
			? result.paths.filter((path) => path.id === this.selectedPathID)
			: result.paths;
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Derived on every read from `$state`; the caller only iterates it.
		const ids = new Set(result.evidence.map((evidence) => evidence.memoryID));
		for (const path of selectedPaths) {
			for (const node of path.nodes) {
				for (const evidence of node.evidence ?? []) ids.add(evidence.memoryID);
			}
			for (const edge of path.edges) {
				for (const evidence of edge.evidence ?? []) ids.add(evidence.memoryID);
			}
		}
		return ids;
	}

	private consumeReasoningEvent(data: Uint8Array): void {
		const event = JSON.parse(new TextDecoder().decode(data)) as ReasoningStreamEvent;
		switch (event.type) {
			case 'context':
				if (event.response) this.result = event.response;
				break;
			case 'token':
				if (this.result) this.result.answer += event.message ?? '';
				break;
			case 'suggestions':
				if (event.response) this.result = event.response;
				break;
			case 'error':
				throw new Error(event.message ?? 'Reasoning stream failed');
		}
	}

	async explain(edge: KnowledgeEdge): Promise<void> {
		this.selectedNodeIDs = [edge.from, edge.to];
		await this.explainNodes(edge.from, edge.to);
	}

	async explainNodes(fromNodeID: string, toNodeID: string): Promise<void> {
		this.loading = true;
		this.error = null;
		this.selectedPathID = null;
		try {
			this.explanation = await session.api.request<ConnectionExplanation>(
				'/v1/knowledge/connections/explain',
				{
					method: 'POST',
					body: { fromNodeID, toNodeID, maxDepth: 4 }
				}
			);
		} catch (error) {
			this.error = error instanceof Error ? error.message : 'Connection explanation failed';
		} finally {
			this.loading = false;
		}
	}

	async review(edge: KnowledgeEdge, action: 'confirm' | 'dismiss'): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const updated = await session.api.request<KnowledgeEdge>(
				`/v1/knowledge/edges/${encodeURIComponent(edge.id)}/${action}`,
				{ method: 'POST', body: {} }
			);
			if (this.graph) {
				this.graph.edges = this.graph.edges.map((candidate) =>
					candidate.id === updated.id ? updated : candidate
				);
			}
			if (this.result) {
				this.result.suggestions = this.result.suggestions.filter(
					(candidate) => candidate.id !== updated.id
				);
			}
		} catch (error) {
			this.error = error instanceof Error ? error.message : 'Connection review failed';
		} finally {
			this.loading = false;
		}
	}
}
