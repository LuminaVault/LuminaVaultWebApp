import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type KnowledgeEvidence = components['schemas']['KnowledgeEvidenceDTO'];
export type KnowledgeNode = components['schemas']['KnowledgeNodeDTO'];
export type KnowledgeEdge = components['schemas']['KnowledgeEdgeDTO'];
export type KnowledgePath = components['schemas']['KnowledgePathDTO'];
export type ReasoningResult = components['schemas']['ReasoningQueryResponse'];
export type ConnectionExplanation = components['schemas']['ConnectionExplanationResponse'];
type ReasoningStreamEvent = components['schemas']['ReasoningStreamEventDTO'];

/**
 * Ask / explain / review over the knowledge graph, for the /brain reasoning
 * panel. Every route is scoped to the active vault by the `X-Vault-ID` header
 * the API client adds. Requests start only from an explicit call; a newer one
 * (or `dispose`) abandons the one in flight, whose late events are dropped.
 */
export class ReasoningViewModel {
	query = $state('');
	result = $state<ReasoningResult | null>(null);
	explanation = $state<ConnectionExplanation | null>(null);
	/** What the explanation is about, for its heading ("Hermes and Cloudflare"); null when unknown. */
	explanationSubject = $state<string | null>(null);
	selectedPathID = $state<string | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);
	/** The suggestion being confirmed or dismissed. */
	reviewing = $state<string | null>(null);
	/** The question `result` answers. */
	private answered: string | null = null;

	private seq = 0;
	/** Bumped by `dispose` only: a review does not abandon the answer it belongs to. */
	private generation = 0;
	private controller: AbortController | null = null;

	/**
	 * Puts `query` in the question box without asking it. An answer to a
	 * different question no longer applies, so it goes.
	 */
	prefill(query: string): void {
		if (!this.result || query.trim() !== this.answered) {
			this.result = null;
			this.explanation = null;
			this.explanationSubject = null;
		}
		this.query = query;
	}

	async reason(): Promise<void> {
		const query = this.query.trim();
		if (!query) return;
		const { mine, signal } = this.begin();
		this.explanation = null;
		this.explanationSubject = null;
		this.result = null;
		this.answered = query;
		try {
			await session.api.requestStream('/v1/knowledge/reason/stream', {
				method: 'POST',
				body: { query, maxDepth: 4, limit: 400 },
				signal,
				// An abandoned stream is aborted too; this covers the frames already read.
				onEvent: (data) => {
					if (mine === this.seq) this.consumeReasoningEvent(data);
				}
			});
		} catch (error) {
			if (mine === this.seq) {
				this.error = friendlyLoadError(error, 'Reasoning query failed');
			}
		} finally {
			this.end(mine);
		}
	}

	/**
	 * Leaves `result` alone: explaining one of its suggested connections must
	 * keep the answer and the suggestions still waiting for review. A caller
	 * starting a fresh explanation clears `result` itself.
	 */
	async explainNodes(
		fromNodeID: string,
		toNodeID: string,
		subject: string | null = null
	): Promise<void> {
		const { mine, signal } = this.begin();
		this.explanation = null;
		this.explanationSubject = subject;
		try {
			const explanation = await session.api.request<ConnectionExplanation>(
				'/v1/knowledge/connections/explain',
				{
					method: 'POST',
					body: { fromNodeID, toNodeID, maxDepth: 4 },
					signal
				}
			);
			if (mine === this.seq) this.explanation = explanation;
		} catch (error) {
			if (mine === this.seq) {
				this.error = friendlyLoadError(error, 'Connection explanation failed');
			}
		} finally {
			this.end(mine);
		}
	}

	async review(edge: KnowledgeEdge, action: 'confirm' | 'dismiss'): Promise<void> {
		if (this.reviewing) return;
		const generation = this.generation;
		this.reviewing = edge.id;
		this.error = null;
		try {
			const updated = await session.api.request<KnowledgeEdge>(
				`/v1/knowledge/edges/${encodeURIComponent(edge.id)}/${action}`,
				{ method: 'POST', body: {} }
			);
			if (generation === this.generation && this.result) {
				this.result.suggestions = this.result.suggestions.filter(
					(candidate) => candidate.id !== updated.id
				);
			}
		} catch (error) {
			if (generation === this.generation) {
				this.error = friendlyLoadError(error, 'Connection review failed');
			}
		} finally {
			if (generation === this.generation) this.reviewing = null;
		}
	}

	selectPath(pathID: string | null): void {
		this.selectedPathID = pathID;
	}

	/**
	 * The memories behind what is on show: the answer's evidence, plus the
	 * evidence on the nodes and edges of its paths (or of the explanation's),
	 * narrowed to the selected path when there is one. Ids as the server sends
	 * them; the page uppercases them to match graph ids.
	 */
	get highlightedMemoryIDs(): Set<string> {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Derived on every read from `$state`; the caller only iterates it.
		const ids = new Set<string>();
		for (const evidence of this.result?.evidence ?? []) ids.add(evidence.memoryID);
		for (const path of this.visiblePaths) {
			for (const node of path.nodes) {
				for (const evidence of node.evidence ?? []) ids.add(evidence.memoryID);
			}
			for (const edge of path.edges) {
				for (const evidence of edge.evidence ?? []) ids.add(evidence.memoryID);
			}
		}
		return ids;
	}

	/** Abandons whatever is in flight; nothing it sends afterwards lands. */
	dispose(): void {
		this.seq++;
		this.generation++;
		this.controller?.abort();
		this.controller = null;
		this.loading = false;
	}

	private get visiblePaths(): KnowledgePath[] {
		const paths = this.explanation?.paths ?? this.result?.paths ?? [];
		return this.selectedPathID ? paths.filter((path) => path.id === this.selectedPathID) : paths;
	}

	private begin(): { mine: number; signal: AbortSignal } {
		this.controller?.abort();
		const controller = new AbortController();
		this.controller = controller;
		this.loading = true;
		this.error = null;
		this.selectedPathID = null;
		return { mine: ++this.seq, signal: controller.signal };
	}

	private end(mine: number): void {
		if (mine !== this.seq) return;
		this.loading = false;
		this.controller = null;
	}

	private consumeReasoningEvent(data: Uint8Array): void {
		const event = JSON.parse(new TextDecoder().decode(data)) as ReasoningStreamEvent;
		switch (event.type) {
			case 'context':
			case 'suggestions':
				if (event.response) this.result = event.response;
				break;
			case 'token':
				if (this.result) this.result.answer += event.message ?? '';
				break;
			case 'error':
				throw new Error(event.message ?? 'Reasoning stream failed');
			case 'result':
			case 'done':
				// Nothing to apply: the answer arrived with `suggestions`, and the
				// stream closing is what ends the request.
				break;
		}
	}
}
