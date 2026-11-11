<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { BrainNode } from '#lib/brain/brain-api.js';
	import { Button } from '#lib/components/ui/button/index.js';

	type Props = {
		/** Notes and memories on screen, in the order to list them. */
		items: BrainNode[];
		selected: string[];
		/** Shown on screen; otherwise hidden and inert, out of the Tab order. */
		open: boolean;
		/** How many notes and memories the server sent when it cut the window; else null. */
		truncatedTo: number | null;
		vaultName: (id: string | undefined) => string | null;
		linkCount: (id: string) => number;
		onActivate: (id: string, additive: boolean) => void;
		onClose: () => void;
	};

	let { items, selected, open, truncatedTo, vaultName, linkCount, onActivate, onClose }: Props =
		$props();

	const selectedSet = $derived(new Set(selected));

	function onRowKeydown(event: KeyboardEvent, id: string): void {
		// A keyboard "click" does not carry the Shift key, so Shift+Enter is read here.
		if (event.key === 'Enter' && event.shiftKey) {
			event.preventDefault();
			onActivate(id, true);
		}
	}

	function links(n: number): string {
		return `${n} connection${n === 1 ? '' : 's'}`;
	}

	/** Moves focus to the first row; the page's "Skip to list" link calls this. */
	export function focusFirst(): void {
		list?.querySelector<HTMLButtonElement>('button[aria-pressed]')?.focus();
	}

	let list = $state<HTMLElement | null>(null);
</script>

<section
	id="brain-list"
	bind:this={list}
	class="brain-list lv-glass-card"
	class:open
	inert={!open}
	aria-label="Notes and memories"
>
	<header class="list-head">
		<p class="lv-kicker">Notes and memories</p>
		<span class="list-count">{items.length}</span>
		{#if open}
			<Button
				variant="ghost"
				size="icon-sm"
				class="ml-auto"
				aria-label="Close list"
				onclick={onClose}><X aria-hidden="true" /></Button
			>
		{/if}
		{#if truncatedTo !== null}
			<p class="list-note">Most recent {truncatedTo} shown</p>
		{/if}
	</header>

	{#if items.length === 0}
		<p class="list-empty">No notes on screen.</p>
	{:else}
		<ul class="rows">
			{#each items as node (node.id)}
				{@const vault = vaultName(node.vaultID)}
				<li>
					<button
						type="button"
						class="row"
						aria-pressed={selectedSet.has(node.id)}
						onclick={(event) => onActivate(node.id, event.shiftKey)}
						onkeydown={(event) => onRowKeydown(event, node.id)}
					>
						<span class="row-label">{node.label}</span>
						<span class="row-meta">
							{node.kind === 'memory' ? 'Memory' : 'Note'}{vault ? ` · ${vault}` : ''} · {links(
								linkCount(node.id)
							)}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.brain-list {
		position: absolute;
		z-index: 15;
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
		backdrop-filter: blur(16px);
		box-shadow: 0 12px 32px -16px rgb(0 0 0 / 0.5);
		/* Phone: the lower part of the page, above the dock the layout already clears. */
		left: 0.75rem;
		right: 0.75rem;
		bottom: 0.75rem;
		height: min(55%, 26rem);
	}
	@media (min-width: 52rem) {
		.brain-list {
			top: var(--brain-toolbar-bottom, 4.5rem);
			right: auto;
			bottom: 0.75rem;
			width: 21rem;
			height: auto;
		}
	}

	/* Hidden until opened; "Skip to list" opens it. */
	.brain-list:not(.open) {
		clip-path: inset(50%);
		width: 1px;
		height: 1px;
		overflow: hidden;
		white-space: nowrap;
		border: 0;
		padding: 0;
	}

	.list-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding: 0.5rem 0.5rem 0.5rem 0.875rem;
		border-bottom: 1px solid var(--border);
	}
	.list-head p {
		margin: 0;
	}
	.list-note {
		flex: 1 0 100%;
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}
	.list-count {
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--muted-foreground);
	}

	.rows {
		flex: 1 1 auto;
		min-height: 0;
		margin: 0;
		/* Phone: the shell's capture button floats over this corner; let the last rows scroll clear of it. */
		padding: 0.25rem 0.25rem 4.5rem;
		overflow-y: auto;
		list-style: none;
	}
	@media (min-width: 48rem) {
		.rows {
			padding-bottom: 0.25rem;
		}
	}
	.row {
		display: flex;
		width: 100%;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.0625rem;
		padding: 0.4375rem 0.625rem;
		border: 1px solid transparent;
		border-radius: calc(var(--radius) - 2px);
		text-align: left;
		outline: none;
		transition: background-color 120ms ease;
	}
	.row:hover {
		background: var(--muted);
	}
	.row:focus-visible {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		border-color: var(--ring);
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--ring) 45%, transparent);
	}
	.row[aria-pressed='true'] {
		background: color-mix(in oklab, var(--lv-graph-highlight) 14%, transparent);
		border-color: color-mix(in oklab, var(--lv-graph-highlight) 55%, transparent);
	}
	.row-label {
		max-width: 100%;
		overflow: hidden;
		font-size: 0.875rem;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--foreground);
	}
	.row-meta {
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}
	.list-empty {
		margin: 0;
		padding: 1rem 0.875rem;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}

	@media (prefers-reduced-motion: reduce) {
		.row {
			transition: none;
		}
	}
</style>
