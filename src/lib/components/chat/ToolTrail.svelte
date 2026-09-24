<script lang="ts">
	import type { ToolTrailItem } from '#lib/chat/tool-trail.js';
	import ToolTrailRow from './ToolTrailRow.svelte';
	import { ChevronDown, ChevronRight } from '@lucide/svelte';

	let {
		items,
		running = false,
		toolCount,
		onPreviewEvent
	}: {
		items: ToolTrailItem[];
		running?: boolean;
		/** Tools actually invoked, from the follower. Not derived from `items`:
		 *  a start and its completion are both `tool` rows, so counting rows
		 *  reported every call twice. */
		toolCount: number;
		onPreviewEvent?: (seq: number) => void;
	} = $props();

	// Collapsed while it runs, because a live trail that grows under the
	// reader pushes the answer around. Expanded once it settles, when the
	// steps are what there is to read.
	let expanded = $state(false);
	let touched = $state(false);
	$effect(() => {
		if (!running && !touched) expanded = true;
	});

	const latest = $derived(items.at(-1));
</script>

{#if items.length > 0}
	<section
		class="border-border/60 bg-muted/30 rounded-xl border px-3 py-2"
		aria-label="Agent activity"
	>
		<button
			type="button"
			class="flex w-full items-center gap-2 text-left"
			aria-expanded={expanded}
			onclick={() => {
				expanded = !expanded;
				touched = true;
			}}
		>
			{#if expanded}
				<ChevronDown class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
			{:else}
				<ChevronRight class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
			{/if}
			<span class="text-muted-foreground text-[0.65rem] font-semibold uppercase tracking-[0.18em]">
				{running ? 'Working' : 'Agent activity'}
			</span>
			{#if !expanded && latest}
				<span class="text-muted-foreground min-w-0 flex-1 truncate text-xs">{latest.title}</span>
			{:else}
				<span class="text-muted-foreground flex-1 text-right text-[0.7rem] tabular-nums">
					{toolCount}
					{toolCount === 1 ? 'tool' : 'tools'}
				</span>
			{/if}
		</button>

		{#if expanded}
			<ul class="mt-1.5 list-none">
				{#each items as item (item.id)}
					<ToolTrailRow
						{item}
						onPreview={onPreviewEvent && item.kind === 'tool'
							? () => onPreviewEvent(item.id)
							: undefined}
					/>
				{/each}
			</ul>
		{/if}
	</section>
{/if}
