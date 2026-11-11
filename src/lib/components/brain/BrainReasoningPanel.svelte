<script lang="ts">
	// Ask how things connect: the question box, the streamed answer, the
	// evidence behind it, the reasoning paths, and the connections the
	// extractor proposed for review. Docked beside the canvas on wide screens
	// (the graph stays usable); a sheet everywhere else.
	import X from '@lucide/svelte/icons/x';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type {
		KnowledgeEdge,
		KnowledgePath,
		ReasoningViewModel
	} from '#lib/brain/reasoning-view-model.svelte.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';

	type Props = {
		reasoning: ReasoningViewModel;
		open: boolean;
		/** Beside the canvas, non-modal. Otherwise a sheet on `side`. */
		docked: boolean;
		side: 'right' | 'bottom';
		/** The active vault's name; answers come from it alone. */
		vaultName: string | null;
		/** Closed from inside with focus on nothing it can go back to. */
		onFocusLost: () => void;
	};

	let {
		reasoning,
		open = $bindable(false),
		docked,
		side,
		vaultName,
		onFocusLost
	}: Props = $props();

	let question = $state<HTMLTextAreaElement | null>(null);
	/**
	 * The sheet's live region is mounted with the sheet, so it stays empty
	 * until the sheet has opened; a region born with "Thinking…" in it is not
	 * announced.
	 */
	let sheetLive = $state(false);

	$effect(() => {
		if (!open) sheetLive = false;
	});
	/** Where focus goes back to when the docked panel closes. */
	let returnTo: HTMLElement | null = null;

	const status = $derived(
		reasoning.loading
			? 'Thinking…'
			: reasoning.result || reasoning.explanation
				? 'Answer ready'
				: ''
	);

	$effect(() => {
		if (!open || !docked) return;
		untrack(() => {
			const active = document.activeElement;
			returnTo = active instanceof HTMLElement && active !== document.body ? active : null;
			question?.focus();
		});
	});

	/** For a second "Ask" while the panel is already open. */
	export function focusQuestion(): void {
		question?.focus();
		question?.setSelectionRange(question.value.length, question.value.length);
	}

	function close(): void {
		open = false;
		if (!docked) return;
		const target = returnTo;
		returnTo = null;
		if (target?.isConnected) target.focus();
		else onFocusLost();
	}

	function submit(event: SubmitEvent): void {
		event.preventDefault();
		void reasoning.reason();
	}

	function onQuestionKeydown(event: KeyboardEvent): void {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			void reasoning.reason();
		}
	}

	function onAsideKeydown(event: KeyboardEvent): void {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		close();
	}

	function pct(n: number): string {
		return `${Math.round(n * 100)}%`;
	}

	function pathLabel(path: KnowledgePath): string {
		return path.nodes.map((node) => node.label).join(' → ') || 'Path';
	}

	function predicate(edge: KnowledgeEdge): string {
		return edge.predicate.replaceAll('_', ' ');
	}
</script>

{#snippet paths(list: KnowledgePath[])}
	<ul class="paths">
		{#each list as path (path.id)}
			<li>
				<button
					type="button"
					class="path"
					aria-pressed={reasoning.selectedPathID === path.id}
					onclick={() =>
						reasoning.selectPath(reasoning.selectedPathID === path.id ? null : path.id)}
				>
					<span class="path-label">{pathLabel(path)}</span>
					<span class="meta">{pct(path.confidence)} path confidence</span>
				</button>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet body()}
	<form class="ask" onsubmit={submit}>
		<label class="sr-only" for="brain-question">Question</label>
		<textarea
			id="brain-question"
			bind:this={question}
			bind:value={reasoning.query}
			onkeydown={onQuestionKeydown}
			rows="2"
			placeholder="Ask how your notes connect…"
			class="question"></textarea>
		<Button type="submit" size="sm" disabled={reasoning.loading || !reasoning.query.trim()}>
			{reasoning.loading ? 'Asking…' : 'Ask'}
		</Button>
	</form>

	{#if reasoning.error}
		<p class="error" role="alert">{reasoning.error}</p>
	{/if}

	{#if reasoning.loading && !reasoning.result && !reasoning.explanation}
		<p class="muted" aria-hidden="true">Tracing the connection…</p>
	{/if}

	{#if reasoning.explanation}
		<section class="block" aria-labelledby="brain-why">
			<h3 id="brain-why" class="lv-kicker">Why this connects</h3>
			{#if reasoning.explanationSubject}
				<p class="subject">{reasoning.explanationSubject}</p>
			{/if}
			<p class="answer">{reasoning.explanation.explanation}</p>
			<p class="meta">{pct(reasoning.explanation.confidence)} confidence</p>
			{#each reasoning.explanation.caveats as caveat (caveat)}
				<p class="caveat">{caveat}</p>
			{/each}
			{#if reasoning.explanation.paths.length}
				{@render paths(reasoning.explanation.paths)}
			{/if}
		</section>
	{/if}

	{#if reasoning.result}
		<section class="block" aria-labelledby="brain-answer">
			<h3 id="brain-answer" class="lv-kicker">Answer</h3>
			<p class="answer">{reasoning.result.answer}</p>
			<p class="meta">{pct(reasoning.result.confidence)} confidence</p>
			{#each reasoning.result.caveats as caveat (caveat)}
				<p class="caveat">{caveat}</p>
			{/each}
		</section>

		{#if reasoning.result.evidence.length}
			<section class="block" aria-labelledby="brain-evidence">
				<h3 id="brain-evidence" class="lv-kicker">Evidence</h3>
				<ul class="evidence">
					{#each reasoning.result.evidence as evidence (evidence.id)}
						<li>
							<a
								class="evidence-link"
								href={resolve(`memories?memory=${encodeURIComponent(evidence.memoryID)}`)}
							>
								<span class="quote">{evidence.quote}</span>
								<span class="open">Open memory</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if reasoning.result.paths.length}
			<section class="block" aria-labelledby="brain-paths">
				<h3 id="brain-paths" class="lv-kicker">Paths</h3>
				{@render paths(reasoning.result.paths)}
			</section>
		{/if}

		{#if reasoning.result.suggestions.length}
			<section class="block" aria-labelledby="brain-suggestions">
				<h3 id="brain-suggestions" class="lv-kicker">Connections to review</h3>
				<ul class="suggestions">
					{#each reasoning.result.suggestions as edge (edge.id)}
						<li class="suggestion">
							<button
								type="button"
								class="suggestion-title"
								onclick={() => void reasoning.explainNodes(edge.from, edge.to)}
							>
								{predicate(edge)} · {pct(edge.confidence)}
							</button>
							{#if edge.rationale}<p class="meta">{edge.rationale}</p>{/if}
							{#if edge.counterEvidence}<p class="caveat">{edge.counterEvidence}</p>{/if}
							<div class="review">
								<Button
									variant="outline"
									size="sm"
									disabled={reasoning.reviewing !== null}
									onclick={() => void reasoning.review(edge, 'confirm')}>Confirm</Button
								>
								<Button
									variant="ghost"
									size="sm"
									disabled={reasoning.reviewing !== null}
									onclick={() => void reasoning.review(edge, 'dismiss')}>Dismiss</Button
								>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}

	<!-- The vault line stays with an answer on show: the graph spans every vault, the answers do not. -->
	<div class="about">
		{#if !reasoning.loading && !reasoning.result && !reasoning.explanation && !reasoning.error}
			<p class="muted">Ask how your notes and memories connect.</p>
		{/if}
		<p class="meta">Answers draw on the knowledge in {vaultName ?? 'your current vault'}.</p>
	</div>
{/snippet}

<!-- Always in the page, so the docked panel's "Thinking…" is a change it announces. -->
<p class="sr-only" role="status">{docked && open ? status : ''}</p>

{#if docked}
	{#if open}
		<!-- Escape from anywhere inside closes it; the keys come from the controls within. -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<aside
			class="reasoning docked"
			aria-labelledby="brain-reasoning-title"
			data-brain-reasoning
			onkeydown={onAsideKeydown}
		>
			<header class="head">
				<h2 id="brain-reasoning-title" class="title">Ask your graph</h2>
				<Button variant="ghost" size="icon-sm" aria-label="Close" onclick={close}>
					<X aria-hidden="true" />
				</Button>
			</header>
			<div class="scroll">
				{@render body()}
			</div>
		</aside>
	{/if}
{:else}
	<Sheet.Root bind:open>
		<Sheet.Content
			{side}
			data-brain-reasoning
			class={side === 'bottom'
				? 'max-h-[85dvh] gap-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
				: 'w-[24rem] gap-0 sm:max-w-[24rem]'}
			onOpenAutoFocus={(event) => {
				event.preventDefault();
				question?.focus();
				sheetLive = true;
			}}
		>
			<Sheet.Header class="border-b border-border px-5 pt-5 pb-4">
				<Sheet.Title>Ask your graph</Sheet.Title>
			</Sheet.Header>
			<p class="sr-only" role="status">{sheetLive ? status : ''}</p>
			<div class="scroll">
				{@render body()}
			</div>
		</Sheet.Content>
	</Sheet.Root>
{/if}

<style>
	/* As with the filters: the answer lights points on the graph, so keep it readable behind the sheet. */
	:global([data-slot='sheet-overlay']:has(~ [data-brain-reasoning])) {
		background: color-mix(in oklab, var(--lv-background-base) 18%, transparent);
		backdrop-filter: none;
	}

	.reasoning.docked {
		display: flex;
		width: 22rem;
		flex: none;
		flex-direction: column;
		min-height: 0;
		border-left: 1px solid var(--border);
		background: var(--popover);
		color: var(--popover-foreground);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 3rem;
		padding: 0.5rem 0.5rem 0.5rem 1.25rem;
		border-bottom: 1px solid var(--border);
	}
	/* The same face as the sheet's title (and the filter sheet's), not the display serif h2s get. */
	.title {
		margin: 0;
		font-family: var(--lv-font-body);
		font-size: 1rem;
		font-weight: 500;
		letter-spacing: normal;
		color: var(--foreground);
	}
	.subject {
		margin: 0;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--foreground);
	}
	.scroll {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 1.25rem;
		min-height: 0;
		overflow-y: auto;
		padding: 1rem 1.25rem 1.25rem;
	}

	.ask {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.5rem;
	}
	.question {
		width: 100%;
		min-height: 3.75rem;
		padding: 0.5rem 0.625rem;
		border: 1px solid var(--input);
		border-radius: var(--radius);
		background: var(--background);
		color: var(--foreground);
		font-size: 0.875rem;
		line-height: 1.4;
		resize: vertical;
		outline: none;
		transition:
			border-color 150ms ease,
			box-shadow 150ms ease;
	}
	.question::placeholder {
		color: var(--muted-foreground);
	}
	.question:focus-visible {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
	}

	.about {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.block {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	h3 {
		margin: 0;
	}
	.answer {
		margin: 0;
		font-size: 0.875rem;
		line-height: 1.55;
		white-space: pre-wrap;
		color: var(--foreground);
	}
	.meta,
	.muted {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}
	.muted {
		font-size: 0.8125rem;
	}
	.caveat {
		margin: 0;
		padding-left: 0.625rem;
		border-left: 2px solid var(--warning);
		font-size: 0.75rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}
	.error {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--destructive);
	}

	.paths,
	.evidence,
	.suggestions {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.path,
	.evidence-link {
		display: flex;
		width: 100%;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.5rem 0.625rem;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: var(--background);
		color: inherit;
		text-align: left;
		outline: none;
		transition:
			border-color 120ms ease,
			background-color 120ms ease;
	}
	.path:hover,
	.evidence-link:hover {
		background: var(--muted);
	}
	.path:focus-visible,
	.evidence-link:focus-visible,
	.suggestion-title:focus-visible {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--ring) 60%, transparent);
	}
	.path[aria-pressed='true'] {
		border-color: var(--lv-graph-highlight);
		background: color-mix(in oklab, var(--lv-graph-highlight) 12%, var(--background));
	}
	.path-label {
		font-size: 0.8125rem;
		color: var(--foreground);
	}
	.quote {
		padding-left: 0.625rem;
		border-left: 2px solid var(--primary);
		font-size: 0.8125rem;
		line-height: 1.45;
		color: var(--foreground);
	}
	.open {
		font-size: 0.75rem;
		color: var(--primary);
	}

	.suggestion {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		padding: 0.625rem;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
	}
	.suggestion-title {
		align-self: flex-start;
		border-radius: 0.25rem;
		font-size: 0.8125rem;
		font-weight: 500;
		text-align: left;
		color: var(--primary);
		outline: none;
	}
	.review {
		display: flex;
		gap: 0.375rem;
	}

	@media (prefers-reduced-motion: reduce) {
		.question,
		.path,
		.evidence-link {
			transition: none;
		}
	}
</style>
