<script lang="ts">
	import List from '@lucide/svelte/icons/list';
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { MediaQuery } from 'svelte/reactivity';
	import type { BrainNode } from '#lib/brain/brain-api.js';
	import { searchNodes } from '#lib/brain/graph-model.js';
	import { Button } from '#lib/components/ui/button/index.js';

	type Props = {
		/** Every point on screen; search runs over these. */
		nodes: BrainNode[];
		/** Notes and memories on screen. */
		notes: number;
		links: number;
		/** How many notes and memories the server sent when it cut the window; else null. */
		truncatedTo: number | null;
		/** The graph on screen is not the one the controls describe (a refused refetch). */
		stale: boolean;
		onRetry: () => void;
		view: '2d' | '3d';
		filterCount: number;
		panelOpen: boolean;
		listOpen: boolean;
		focused: boolean;
		/** Vault name for a search result's second line. */
		vaultName: (id: string | undefined) => string | null;
		onView: (view: '2d' | '3d') => void;
		onFilters: () => void;
		onList: () => void;
		onFullGraph: () => void;
		/** A search result; `additive` (Shift) adds it to the selection. */
		onPick: (id: string, additive: boolean) => void;
		searchInput?: HTMLInputElement | null;
		/** Where focus goes back to when the list closes. */
		listButton?: HTMLElement | null;
	};

	let {
		nodes,
		notes,
		links,
		truncatedTo,
		stale,
		onRetry,
		view,
		filterCount,
		panelOpen,
		listOpen,
		focused,
		vaultName,
		onView,
		onFilters,
		onList,
		onFullGraph,
		onPick,
		searchInput = $bindable(null),
		listButton = $bindable(null)
	}: Props = $props();

	const KIND_LABEL: Record<string, string> = {
		note: 'Note',
		memory: 'Memory',
		tag: 'Tag',
		author: 'Author',
		entity: 'Mention',
		space: 'Space'
	};

	let query = $state('');
	let active = $state(0);
	/** Closed by Escape, a pick or a blur until the next keystroke. */
	let dismissed = $state(false);

	const results = $derived(searchNodes(nodes, query, 8));
	const open = $derived(!dismissed && query.trim() !== '' && results.length > 0);
	const noMatch = $derived(!dismissed && query.trim() !== '' && results.length === 0);

	/** Phones: the totals shrink to numbers, said in full to a screen reader. */
	const compact = new MediaQuery('max-width: 29.99rem');
	const itemsText = $derived(notes === 1 ? '1 note or memory' : `${notes} notes and memories`);
	const linksText = $derived(`${links} connection${links === 1 ? '' : 's'}`);
	const noMatchText = $derived(
		truncatedTo === null
			? `No match for “${query.trim()}” in your notes and memories.`
			: `No match in the ${truncatedTo} most recent notes and memories.`
	);

	function pick(node: BrainNode, additive = false): void {
		onPick(node.id, additive);
		query = '';
		active = 0;
		dismissed = true;
	}

	function onInput(): void {
		dismissed = false;
		active = 0;
	}

	function onKeydown(event: KeyboardEvent): void {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			if (!open) {
				dismissed = false;
				return;
			}
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + results.length) % results.length;
		} else if (event.key === 'Enter') {
			const node = open ? results[active] : undefined;
			if (!node) return;
			event.preventDefault();
			pick(node, event.shiftKey);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			if (open || noMatch) {
				dismissed = true;
			} else if (query !== '') {
				query = '';
			} else {
				searchInput?.blur();
			}
		}
	}

	/** Retry goes away once the refetch starts: focus moves to List first, not to <body>. */
	function retry(event: MouseEvent): void {
		if (event.currentTarget === document.activeElement) listButton?.focus();
		onRetry();
	}

	function optionID(i: number): string {
		return `brain-search-option-${i}`;
	}
</script>

<div class="brain-toolbar lv-glass-card" data-testid="brain-toolbar">
	<div class="search" role="search">
		<Search class="search-icon size-4" aria-hidden="true" />
		<input
			bind:this={searchInput}
			bind:value={query}
			oninput={onInput}
			onkeydown={onKeydown}
			onblur={() => (dismissed = true)}
			onfocus={() => (dismissed = false)}
			type="search"
			role="combobox"
			aria-label="Search notes and memories"
			aria-autocomplete="list"
			aria-expanded={open}
			aria-controls="brain-search-results"
			aria-activedescendant={open ? optionID(active) : undefined}
			placeholder="Search notes and memories"
			autocomplete="off"
			spellcheck="false"
			class="search-input"
		/>
		<kbd class="search-key" aria-hidden="true">/</kbd>

		<!-- Always mounted, so the combobox's aria-controls always resolves. -->
		<ul
			id="brain-search-results"
			role="listbox"
			aria-label="Matching notes and memories"
			class="results"
			hidden={!open}
		>
			{#if open}
				{#each results as node, i (node.id)}
					{@const vault = vaultName(node.vaultID)}
					<!-- Keyboard selection lives on the combobox (aria-activedescendant); a
					     pointer press must not blur it before the click lands. -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id={optionID(i)}
						role="option"
						aria-selected={i === active}
						class="result"
						onpointerdown={(event) => event.preventDefault()}
						onpointermove={() => (active = i)}
						onclick={(event) => pick(node, event.shiftKey)}
					>
						<span class="result-label">{node.label}</span>
						<span class="result-meta">
							{KIND_LABEL[node.kind] ?? node.kind}{vault ? ` · ${vault}` : ''}
						</span>
					</li>
				{/each}
			{/if}
		</ul>
		{#if noMatch}
			<p class="results no-match" aria-hidden="true">{noMatchText}</p>
		{/if}
		<!-- Always in the DOM, so a screen reader hears the text change. -->
		<p class="sr-only" role="status">{noMatch ? noMatchText : ''}</p>
	</div>

	<div class="controls">
		<div class="segmented" role="group" aria-label="View">
			<button
				type="button"
				class="segment"
				aria-pressed={view === '2d'}
				onclick={() => onView('2d')}>2D</button
			>
			<button
				type="button"
				class="segment"
				aria-pressed={view === '3d'}
				onclick={() => onView('3d')}>3D</button
			>
		</div>

		<Button
			variant="outline"
			size="sm"
			aria-haspopup="dialog"
			aria-expanded={panelOpen}
			onclick={onFilters}
		>
			<SlidersHorizontal class="narrow-hide" aria-hidden="true" />
			Filters
			{#if filterCount > 0}
				<span class="filter-count">{filterCount}<span class="sr-only"> changed</span></span>
			{/if}
		</Button>

		<Button
			bind:ref={listButton}
			variant="outline"
			size="sm"
			aria-expanded={listOpen}
			aria-controls="brain-list"
			onclick={onList}
		>
			<List class="narrow-hide" aria-hidden="true" />
			List
		</Button>

		{#if focused}
			<Button variant="ghost" size="sm" onclick={onFullGraph}>
				<Undo2 aria-hidden="true" />
				Full graph
			</Button>
		{/if}

		<div class="status">
			{#if stale}
				<p class="note stale" data-testid="brain-stale">
					Showing an earlier graph
					<button type="button" class="retry" onclick={retry}>Retry</button>
				</p>
			{/if}
			{#if truncatedTo !== null}
				<p class="note" data-testid="brain-truncated">Most recent {truncatedTo} shown</p>
			{/if}
			<p class="counts" data-testid="brain-counts" aria-live="polite">
				{#if compact.current}
					<span class="sr-only">{itemsText} · {linksText}</span>
					<span aria-hidden="true">{notes} · {links}</span>
				{:else}
					{itemsText} · {linksText}
				{/if}
			</p>
		</div>
	</div>
</div>

<style>
	.brain-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem 0.5rem;
		padding: 0.375rem;
		backdrop-filter: blur(16px);
		box-shadow: 0 8px 24px -16px rgb(0 0 0 / 0.45);
	}

	.search {
		position: relative;
		flex: 1 1 100%;
		min-width: 0;
	}
	@media (min-width: 52rem) {
		.search {
			flex: 0 0 17rem;
		}
	}
	.search :global(.search-icon) {
		position: absolute;
		top: 50%;
		left: 0.625rem;
		transform: translateY(-50%);
		color: var(--muted-foreground);
		pointer-events: none;
	}
	.search-input {
		width: 100%;
		height: 2rem;
		padding: 0 2rem 0 2.125rem;
		border: 1px solid var(--input);
		border-radius: var(--radius);
		background: var(--background);
		color: var(--foreground);
		font-size: 0.875rem;
		outline: none;
		transition:
			border-color 150ms ease,
			box-shadow 150ms ease;
	}
	.search-input::placeholder {
		color: var(--muted-foreground);
	}
	.search-input::-webkit-search-cancel-button {
		display: none;
	}
	.search-input:focus-visible {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
	}
	.search-key {
		position: absolute;
		top: 50%;
		right: 0.5rem;
		transform: translateY(-50%);
		min-width: 1.25rem;
		padding: 0 0.25rem;
		border: 1px solid var(--border);
		border-radius: 0.3rem;
		font-family: var(--lv-font-mono);
		font-size: 0.6875rem;
		line-height: 1.1rem;
		text-align: center;
		color: var(--muted-foreground);
		pointer-events: none;
	}
	.search-input:focus + .search-key {
		display: none;
	}

	.results {
		position: absolute;
		top: calc(100% + 0.375rem);
		left: 0;
		right: 0;
		z-index: 30;
		margin: 0;
		padding: 0.25rem;
		list-style: none;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--popover);
		color: var(--popover-foreground);
		box-shadow: 0 12px 32px -12px rgb(0 0 0 / 0.5);
	}
	.result {
		display: flex;
		flex-direction: column;
		gap: 0.0625rem;
		padding: 0.375rem 0.5rem;
		border-radius: 0.4rem;
		cursor: pointer;
	}
	.result[aria-selected='true'] {
		background: var(--muted);
	}
	.result-label {
		overflow: hidden;
		font-size: 0.875rem;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.result-meta {
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}
	.no-match {
		padding: 0.5rem 0.625rem;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}

	.controls {
		display: flex;
		flex: 1 1 auto;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
	}

	.segmented {
		display: inline-flex;
		height: 1.75rem;
		padding: 0.125rem;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: var(--background);
	}
	.segment {
		min-width: 2.25rem;
		padding: 0 0.5rem;
		border-radius: calc(var(--radius) - 4px);
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--muted-foreground);
		outline: none;
		transition:
			background-color 150ms ease,
			color 150ms ease;
	}
	.segment:hover {
		color: var(--foreground);
	}
	.segment[aria-pressed='true'] {
		background: var(--muted);
		color: var(--foreground);
	}
	.segment:focus-visible {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--ring) 60%, transparent);
	}

	.filter-count {
		display: inline-grid;
		min-width: 1.125rem;
		height: 1.125rem;
		place-items: center;
		padding: 0 0.25rem;
		border-radius: 999px;
		background: var(--primary);
		color: var(--primary-foreground);
		font-size: 0.6875rem;
		font-weight: 600;
		line-height: 1;
	}

	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.25rem 0.75rem;
		margin: 0 0.25rem 0 auto;
	}
	.counts,
	.note {
		margin: 0;
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: var(--muted-foreground);
	}
	.stale {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		color: var(--foreground);
	}
	.stale::before {
		content: '';
		width: 0.375rem;
		height: 0.375rem;
		border-radius: 999px;
		background: var(--warning);
	}
	.retry {
		padding: 0 0.25rem;
		border-radius: 0.25rem;
		font-weight: 500;
		color: var(--primary);
		text-decoration: underline;
		text-underline-offset: 3px;
		outline: none;
	}
	.retry:focus-visible {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--ring) 60%, transparent);
	}

	/* Phone: drop the button icons so the counts share the controls' row. */
	@media (max-width: 26rem) {
		.controls :global(.narrow-hide) {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.search-input,
		.segment {
			transition: none;
		}
	}
</style>
