<script lang="ts">
	// Whatever stands in for the graph: the first load, a failure, a focus
	// that is gone, an empty account, or filters that hide everything.
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';

	type GraphStateKind = 'loading' | 'failed' | 'missing-focus' | 'empty' | 'all-hidden';

	type Props = {
		kind: GraphStateKind;
		/** The failure's message. */
		message?: string;
		onRetry: () => void;
		/** Offered when a failed load asked for a vault set; null otherwise. */
		onAllVaults: (() => void) | null;
		onFullGraph: () => void;
		onResetFilters: () => void;
		/** "Show full graph", which takes focus when the focus is gone. */
		fullGraphButton?: HTMLElement | null;
	};

	let {
		kind,
		message = '',
		onRetry,
		onAllVaults,
		onFullGraph,
		onResetFilters,
		fullGraphButton = $bindable(null)
	}: Props = $props();
</script>

<div class="state">
	{#if kind === 'loading'}
		<p class="state-body" aria-hidden="true" data-testid="brain-state">Mapping your notes…</p>
	{:else if kind === 'failed'}
		<div class="state-card" role="alert" data-testid="brain-state">
			<p class="state-title">The graph did not load</p>
			<p class="state-body">{message}</p>
			<div class="state-actions">
				<Button size="sm" onclick={onRetry}>Retry</Button>
				{#if onAllVaults}
					<Button variant="outline" size="sm" onclick={onAllVaults}>Show all vaults</Button>
				{/if}
			</div>
		</div>
	{:else if kind === 'missing-focus'}
		<div class="state-card" data-testid="brain-state">
			<p class="state-title">That is no longer in your graph</p>
			<p class="state-body">It may have been deleted.</p>
			<Button bind:ref={fullGraphButton} size="sm" onclick={onFullGraph}>Show full graph</Button>
		</div>
	{:else if kind === 'empty'}
		<div class="state-card" data-testid="brain-state">
			<p class="state-title">Nothing to map yet</p>
			<p class="state-body">
				Capture a note or a memory and it shows up here, joined to everything it mentions.
			</p>
			<Button href={resolve('home')}>Capture something</Button>
		</div>
	{:else}
		<div class="state-card" data-testid="brain-state">
			<p class="state-title">No notes match these filters</p>
			<p class="state-body">Every note on the graph is hidden by a filter.</p>
			<Button variant="outline" size="sm" onclick={onResetFilters}>Reset filters</Button>
		</div>
	{/if}
</div>

<style>
	.state {
		position: absolute;
		inset: 0;
		z-index: 10;
		display: grid;
		place-items: center;
		padding: 1.5rem;
		pointer-events: none;
	}
	.state-card {
		display: flex;
		max-width: 24rem;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		padding: 2rem 1.75rem;
		border: 1px dashed color-mix(in oklab, var(--border) 100%, transparent);
		border-radius: 1rem;
		background: color-mix(in oklab, var(--lv-background-base) 88%, transparent);
		text-align: center;
		pointer-events: auto;
	}
	.state-title {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		color: var(--foreground);
	}
	.state-body {
		margin: 0;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}
	.state-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem;
	}
</style>
