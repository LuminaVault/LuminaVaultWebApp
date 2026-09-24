<script lang="ts">
	// The reasoning side panel: trace a question across the knowledge graph,
	// read the evidence behind an answer, and confirm or dismiss the
	// connections the extractor proposed.
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import type { BrainGraphMode } from '#lib/brain/graph-3d.js';
	import type {
		KnowledgeEdge,
		KnowledgeEvidence,
		KnowledgeWorkbenchViewModel
	} from '#lib/brain/knowledge-view-model.svelte.js';

	let {
		knowledge,
		mode,
		onReason,
		onSelectPath,
		onClearSelection,
		onExplainSelected,
		onExplainEdge,
		onReviewEdge,
		onOpenEvidence
	}: {
		knowledge: KnowledgeWorkbenchViewModel;
		mode: BrainGraphMode;
		onReason: () => void;
		onSelectPath: (pathID: string) => void;
		onClearSelection: () => void;
		onExplainSelected: () => void;
		onExplainEdge: (edge: KnowledgeEdge) => void;
		onReviewEdge: (edge: KnowledgeEdge, action: 'confirm' | 'dismiss') => void;
		onOpenEvidence: (evidence: KnowledgeEvidence) => void;
	} = $props();

	function submit(event: SubmitEvent): void {
		event.preventDefault();
		onReason();
	}
</script>

<aside class="reasoning-workbench lv-glass-card" aria-label="Reasoning workbench">
	<div class="workbench-heading">
		<div>
			<strong>Reason over your brain</strong>
			<span>{knowledge.graph?.nodes.length ?? 0} knowledge nodes</span>
		</div>
	</div>

	{#if mode === 'knowledge'}
		<div class="connection-picker" aria-live="polite">
			{#if knowledge.selectedNodes.length === 0}
				<span>Select a claim, entity, or event to start a connection trace.</span>
			{:else if knowledge.selectedNodes.length === 1}
				<span
					><strong>{knowledge.selectedNodes[0].label}</strong> selected. Choose another node.</span
				>
			{:else}
				<div>
					<span
						><strong>{knowledge.selectedNodes[0].label}</strong> ↔
						<strong>{knowledge.selectedNodes[1].label}</strong></span
					>
					<Button variant="ghost" size="sm" onclick={onExplainSelected}
						>Explain this connection</Button
					>
				</div>
			{/if}
			{#if knowledge.selectedNodes.length}
				<Button variant="ghost" size="sm" onclick={onClearSelection}>Clear</Button>
			{/if}
		</div>
	{/if}

	<form onsubmit={submit}>
		<label class="sr-only" for="reasoning-query">Ask a reasoning question</label>
		<Input
			id="reasoning-query"
			bind:value={knowledge.query}
			placeholder="What changed my view on…?"
		/>
		<Button type="submit" variant="outline" disabled={knowledge.loading || !knowledge.query.trim()}>
			{knowledge.loading ? 'Tracing…' : 'Trace'}
		</Button>
	</form>

	{#if knowledge.error}
		<p class="workbench-error" role="alert">{knowledge.error}</p>
	{/if}

	{#if knowledge.result}
		<div class="reasoning-result" aria-live="polite">
			<p>{knowledge.result.answer}</p>
			<span>{Math.round(knowledge.result.confidence * 100)}% confidence</span>
			{#each knowledge.result.caveats as caveat (caveat)}
				<small>△ {caveat}</small>
			{/each}
			{#if knowledge.result.evidence.length}
				<details>
					<summary>{knowledge.result.evidence.length} evidence sources</summary>
					{#each knowledge.result.evidence as evidence (evidence.id)}
						<button class="evidence-link" type="button" onclick={() => onOpenEvidence(evidence)}>
							<blockquote>{evidence.quote}</blockquote>
							<small>Open source memory</small>
						</button>
					{/each}
				</details>
			{/if}
			{#if knowledge.result.paths.length}
				<details>
					<summary>{knowledge.result.paths.length} reasoning paths</summary>
					{#each knowledge.result.paths as path (path.id)}
						<button
							class:active-path={knowledge.selectedPathID === path.id}
							class="reasoning-path"
							type="button"
							onclick={() => onSelectPath(path.id)}
						>
							<strong>{path.nodes.map((node) => node.label).join(' → ')}</strong>
							<small>{Math.round(path.confidence * 100)}% path confidence</small>
						</button>
					{/each}
				</details>
			{/if}
		</div>
	{/if}

	{#if knowledge.explanation}
		<div class="connection-explanation" aria-live="polite">
			<strong>Why this connects</strong>
			<p>{knowledge.explanation.explanation}</p>
			<span>{Math.round(knowledge.explanation.confidence * 100)}% path confidence</span>
			{#each knowledge.explanation.paths as path (path.id)}
				<button
					class="reasoning-path"
					class:active-path={knowledge.selectedPathID === path.id}
					type="button"
					onclick={() => onSelectPath(path.id)}
				>
					<strong>{path.nodes.map((node) => node.label).join(' → ')}</strong>
					<small>{Math.round(path.confidence * 100)}% path confidence</small>
				</button>
			{/each}
		</div>
	{/if}

	{#if knowledge.result?.suggestions.length}
		<div class="suggestions">
			<strong>Connections to review</strong>
			{#each knowledge.result.suggestions as edge (edge.id)}
				<div class="suggestion">
					<button class="explain" type="button" onclick={() => onExplainEdge(edge)}>
						{edge.predicate.replaceAll('_', ' ')} · {Math.round(edge.confidence * 100)}%
					</button>
					{#if edge.rationale}<p>{edge.rationale}</p>{/if}
					{#if edge.counterEvidence}
						<small class="counter-evidence">△ {edge.counterEvidence}</small>
					{/if}
					<div>
						<Button variant="outline" size="sm" onclick={() => onReviewEdge(edge, 'confirm')}
							>Confirm</Button
						>
						<Button variant="ghost" size="sm" onclick={() => onReviewEdge(edge, 'dismiss')}
							>Dismiss</Button
						>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</aside>

<style>
	/* Layout only — the glass surface itself comes from .lv-glass-card. */
	.reasoning-workbench {
		position: absolute;
		right: 1rem;
		top: 5rem;
		z-index: 2;
		display: grid;
		width: min(25rem, calc(100vw - 2rem));
		max-height: calc(100% - 7rem);
		overflow: auto;
		gap: 0.85rem;
		padding: 1rem;
		color: var(--lv-text-primary);
	}
	.workbench-heading div {
		display: grid;
		gap: 0.15rem;
	}
	.workbench-heading span,
	.reasoning-result > span,
	.connection-explanation > span {
		color: var(--lv-text-secondary);
		font-size: 0.75rem;
	}
	.connection-picker {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.65rem;
		border: 1px solid color-mix(in oklab, var(--lv-primary) 28%, transparent);
		border-radius: 0.7rem;
		background: color-mix(in oklab, var(--lv-primary) 10%, transparent);
		font-size: 0.78rem;
		line-height: 1.4;
	}
	.connection-picker > div {
		display: grid;
		gap: 0.45rem;
	}
	.reasoning-workbench form {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.5rem;
	}
	.reasoning-result,
	.connection-explanation,
	.suggestions {
		display: grid;
		gap: 0.55rem;
	}
	.reasoning-result p,
	.connection-explanation p {
		margin: 0;
		line-height: 1.45;
	}
	.reasoning-result small {
		color: var(--warning);
	}
	.reasoning-result blockquote {
		margin: 0.5rem 0;
		padding-left: 0.75rem;
		border-left: 2px solid var(--lv-primary);
		color: var(--lv-text-primary);
	}
	.evidence-link,
	.reasoning-path {
		display: grid;
		width: 100%;
		gap: 0.3rem;
		margin-top: 0.45rem;
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: 0.65rem;
		background: var(--lv-surface);
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.evidence-link:focus-visible,
	.reasoning-path:focus-visible,
	.suggestion .explain:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
	}
	.evidence-link small {
		color: var(--lv-primary);
	}
	.reasoning-path.active-path {
		border-color: var(--lv-accent);
		box-shadow: 0 0 0 1px color-mix(in oklab, var(--lv-accent) 35%, transparent);
	}
	.suggestion {
		display: grid;
		gap: 0.4rem;
		padding: 0.65rem;
		border: 1px solid var(--border);
		border-radius: 0.75rem;
	}
	.suggestion > div {
		display: flex;
		gap: 0.4rem;
	}
	.suggestion .explain {
		border: 0;
		background: transparent;
		padding: 0;
		text-align: left;
		color: var(--lv-primary);
		cursor: pointer;
	}
	.suggestion p,
	.suggestion .counter-evidence {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1.4;
		color: var(--lv-text-secondary);
	}
	.suggestion .counter-evidence {
		color: var(--warning);
	}
	.workbench-error {
		margin: 0;
		color: var(--destructive);
		font-size: 0.8rem;
	}
	@media (max-width: 52rem) {
		.reasoning-workbench {
			top: auto;
			bottom: 1rem;
			max-height: 46%;
		}
	}
</style>
