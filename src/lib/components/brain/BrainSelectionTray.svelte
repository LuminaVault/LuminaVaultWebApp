<script lang="ts">
	import AtSign from '@lucide/svelte/icons/at-sign';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import FileText from '@lucide/svelte/icons/file-text';
	import Hash from '@lucide/svelte/icons/hash';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import User from '@lucide/svelte/icons/user';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import type { BrainNode, NodeKind } from '#lib/brain/brain-api.js';
	import { chipLabel, type TrayAction, type TrayActionID } from '#lib/brain/tray-actions.js';
	import { Button } from '#lib/components/ui/button/index.js';

	type Props = {
		/** The selected points, in the order they were picked. */
		nodes: BrainNode[];
		actions: TrayAction[];
		/** The list takes the left side on desktop and the lower half on phones. */
		listOpen: boolean;
		onRemove: (id: string) => void;
		onClear: () => void;
		onAction: (id: TrayActionID) => void;
		/** The tray is going away with focus inside it; the page puts focus somewhere useful. */
		onEmptied: () => void;
	};

	let { nodes, actions, listOpen, onRemove, onClear, onAction, onEmptied }: Props = $props();

	const ICONS: Record<NodeKind, typeof FileText> = {
		note: FileText,
		memory: Bookmark,
		tag: Hash,
		author: User,
		entity: AtSign,
		space: LayoutGrid
	};
	const KIND: Record<NodeKind, string> = {
		note: 'Note',
		memory: 'Memory',
		tag: 'Tag',
		author: 'Author',
		entity: 'Mention',
		space: 'Space'
	};

	let chipList = $state<HTMLUListElement | null>(null);
	/** Which edges of the chip row hide more chips; each gets a fade. */
	let more = $state<'none' | 'start' | 'end' | 'both'>('none');

	function measure(): void {
		const el = chipList;
		if (!el) return;
		const before = el.scrollLeft > 1;
		const after = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
		more = before && after ? 'both' : before ? 'start' : after ? 'end' : 'none';
	}

	$effect(() => {
		const el = chipList;
		if (!el) return;
		void nodes.length;
		const watch = new ResizeObserver(measure);
		watch.observe(el);
		el.addEventListener('scroll', measure, { passive: true });
		measure();
		return () => {
			watch.disconnect();
			el.removeEventListener('scroll', measure);
		};
	});

	/** Focus moves to the neighbouring chip's remove button, never to <body>. */
	async function remove(index: number, id: string): Promise<void> {
		const last = nodes.length === 1;
		onRemove(id);
		if (last) {
			onEmptied();
			return;
		}
		await tick();
		const buttons = chipList?.querySelectorAll<HTMLButtonElement>('button.chip-remove') ?? [];
		buttons[Math.min(index, buttons.length - 1)]?.focus();
	}

	function clear(): void {
		onClear();
		onEmptied();
	}
</script>

<div class="tray-slot" class:list-open={listOpen}>
	<div class="tray lv-glass-card shadow-lg" role="region" aria-label="Selection" data-brain-tray>
		<div class="chip-row">
			<span class="count" aria-hidden="true">{nodes.length} selected</span>
			<ul class="chips" aria-label="Selected" data-more={more} bind:this={chipList}>
				{#each nodes as node, i (node.id)}
					{@const Icon = ICONS[node.kind]}
					<li class="chip" title={`${KIND[node.kind]}: ${node.label}`}>
						<Icon class="chip-icon" aria-hidden="true" />
						<span class="chip-label">{chipLabel(node.label)}</span>
						<span class="sr-only">({KIND[node.kind]})</span>
						<button
							type="button"
							class="chip-remove"
							aria-label="Remove {node.label} ({KIND[node.kind]})"
							onclick={() => void remove(i, node.id)}
						>
							<X aria-hidden="true" />
						</button>
					</li>
				{/each}
			</ul>
		</div>

		<div class="actions">
			{#each actions as action (action.id)}
				<!-- Disabled actions stay put and focusable, and say why. -->
				<Button
					variant={action.enabled ? 'secondary' : 'outline'}
					size="sm"
					class="tray-action"
					aria-disabled={action.enabled ? undefined : 'true'}
					aria-describedby={action.enabled ? undefined : `brain-tray-why-${action.id}`}
					title={action.reason ?? undefined}
					onclick={() => {
						if (action.enabled) onAction(action.id);
					}}>{action.label}</Button
				>
				{#if action.reason}
					<span id="brain-tray-why-{action.id}" hidden>{action.reason}</span>
				{/if}
			{/each}
			<Button variant="ghost" size="sm" class="tray-clear" onclick={clear}>Clear</Button>
		</div>
	</div>
</div>

<style>
	/*
	 * Bottom centre of the canvas. Phones: full width, lifted clear of the
	 * shell's floating capture button, which sits over the card's bottom-right
	 * corner below 48rem.
	 */
	.tray-slot {
		position: absolute;
		left: 0.75rem;
		right: 0.75rem;
		bottom: 0.75rem;
		z-index: 18;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	@media (max-width: 47.99rem) {
		.tray-slot {
			bottom: 4.25rem;
		}
	}
	/* Phone list: the lower part of the card. The tray sits on top of it. */
	@media (max-width: 51.99rem) {
		.tray-slot.list-open {
			bottom: calc(min(55%, 26rem) + 1.25rem);
		}
	}
	/* Desktop list: a 21rem column on the left. The tray centres in what is left. */
	@media (min-width: 52rem) {
		.tray-slot.list-open {
			left: calc(21rem + 1.5rem);
		}
	}

	.tray {
		display: flex;
		min-width: 0;
		max-width: min(100%, 46rem);
		flex-direction: column;
		gap: 0.375rem;
		padding: 0.375rem;
		backdrop-filter: blur(16px);
		pointer-events: auto;
	}

	.chip-row {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 0.5rem;
	}
	.count {
		flex: none;
		padding-left: 0.375rem;
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: var(--muted-foreground);
	}
	/* More chips than fit: the row scrolls; the actions below stay put. */
	.chips {
		display: flex;
		min-width: 0;
		flex: 1 1 auto;
		gap: 0.375rem;
		margin: 0;
		padding: 0.125rem;
		overflow-x: auto;
		list-style: none;
		scrollbar-width: thin;
		overscroll-behavior-x: contain;
	}
	/* Fades only on an edge that hides more chips. */
	.chips[data-more='end'] {
		mask-image: linear-gradient(to right, black calc(100% - 2rem), transparent);
	}
	.chips[data-more='start'] {
		mask-image: linear-gradient(to left, black calc(100% - 2rem), transparent);
	}
	.chips[data-more='both'] {
		mask-image: linear-gradient(
			to right,
			transparent,
			black 2rem,
			black calc(100% - 2rem),
			transparent
		);
	}
	.chip {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 0.375rem;
		height: 1.75rem;
		padding: 0 0.125rem 0 0.5rem;
		border: 1px solid color-mix(in oklab, var(--lv-graph-highlight) 55%, transparent);
		border-radius: 999px;
		background: color-mix(in oklab, var(--lv-graph-highlight) 12%, var(--background));
		font-size: 0.8125rem;
		white-space: nowrap;
		color: var(--foreground);
	}
	.chip :global(.chip-icon) {
		width: 0.875rem;
		height: 0.875rem;
		flex: none;
		color: var(--muted-foreground);
	}
	.chip-remove {
		display: inline-grid;
		width: 1.375rem;
		height: 1.375rem;
		place-items: center;
		border-radius: 999px;
		color: var(--muted-foreground);
		outline: none;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}
	.chip-remove :global(svg) {
		width: 0.8125rem;
		height: 0.8125rem;
	}
	.chip-remove:hover {
		background: var(--muted);
		color: var(--foreground);
	}
	.chip-remove:focus-visible {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--ring) 70%, transparent);
		color: var(--foreground);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
	}
	.actions :global(.tray-action[aria-disabled='true']) {
		background: var(--ds-bg-subtle, #1d1d21);
		color: var(--ds-text-disabled, #6b6b75);
		border-color: var(--ds-border-hairline, rgba(255, 255, 255, 0.07));
		opacity: 1;
		cursor: not-allowed;
	}
	.actions :global(.tray-action[aria-disabled='true']:hover) {
		background: var(--ds-bg-subtle, #1d1d21);
		color: var(--ds-text-disabled, #6b6b75);
	}
	.actions :global(.tray-clear) {
		margin-left: auto;
	}

	@media (prefers-reduced-motion: reduce) {
		.chip-remove {
			transition: none;
		}
	}
</style>
