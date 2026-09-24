<script lang="ts">
	// Memory-layer facet filters. The values are drafts — nothing reloads until
	// Apply writes them to the query string, which is what drives the scene.
	import type { CardState } from '#lib/dashboard/card-state.js';
	import type { MemoryFacetsResponse } from '#lib/brain/brain-view-model.svelte.js';

	let {
		provider = $bindable(),
		model = $bindable(),
		source = $bindable(),
		dateRange = $bindable(),
		facets,
		onApply
	}: {
		provider: string;
		model: string;
		source: string;
		dateRange: string;
		facets: CardState<MemoryFacetsResponse>;
		onApply: () => void;
	} = $props();
</script>

<div class="brain-filters">
	<select bind:value={provider} aria-label="Filter by provider">
		<option value="">All providers</option>
		{#if facets.status === 'loaded'}
			{#each facets.value.providers as facet (facet.value)}
				<option value={facet.value}>{facet.value} ({facet.count})</option>
			{/each}
		{/if}
	</select>
	<select bind:value={model} aria-label="Filter by model">
		<option value="">All models</option>
		{#if facets.status === 'loaded'}
			{#each facets.value.models as facet (facet.value)}
				<option value={facet.value}>{facet.value} ({facet.count})</option>
			{/each}
		{/if}
	</select>
	<select bind:value={source} aria-label="Filter by source">
		<option value="">All sources</option>
		{#if facets.status === 'loaded'}
			{#each facets.value.sources as facet (facet.value)}
				<option value={facet.value}>{facet.value.replaceAll('_', ' ')} ({facet.count})</option>
			{/each}
		{/if}
	</select>
	<select bind:value={dateRange} aria-label="Filter by date">
		<option value="">All time</option>
		<option value="7">Last 7 days</option>
		<option value="30">Last 30 days</option>
		<option value="90">Last 90 days</option>
	</select>
	<button type="button" onclick={onApply}>Apply</button>
</div>

<style>
	.brain-filters {
		position: absolute;
		top: 1rem;
		right: 1rem;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.4rem;
		max-width: min(46rem, calc(100% - 2rem));
	}
	.brain-filters select,
	.brain-filters button {
		border: 1px solid var(--border);
		border-radius: 0.6rem;
		background: color-mix(in oklab, var(--background) 85%, transparent);
		padding: 0.45rem 0.65rem;
		font-size: 0.75rem;
		color: var(--lv-text-primary);
		backdrop-filter: blur(12px);
		-webkit-backdrop-filter: blur(12px);
	}
	.brain-filters select:focus-visible,
	.brain-filters button:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
	}
	.brain-filters button {
		cursor: pointer;
		color: var(--lv-primary);
		font-weight: 600;
	}
</style>
