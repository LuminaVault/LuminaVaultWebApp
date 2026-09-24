<script lang="ts">
	import type { ToolTrailItem } from '#lib/chat/tool-trail.js';
	import { CircleCheck, CircleDashed, Hand, TriangleAlert, Wrench } from '@lucide/svelte';

	let { item, onPreview }: { item: ToolTrailItem; onPreview?: () => void } = $props();

	const Icon = $derived(
		item.kind === 'tool'
			? Wrench
			: item.kind === 'approval'
				? Hand
				: item.kind === 'failure'
					? TriangleAlert
					: item.kind === 'success'
						? CircleCheck
						: CircleDashed
	);
</script>

<li class="flex items-start gap-2.5 py-1">
	<Icon
		class={`mt-0.5 size-3.5 shrink-0 ${item.kind === 'failure' ? 'text-destructive' : 'text-muted-foreground'}`}
		aria-hidden="true"
	/>
	<div class="min-w-0 flex-1">
		<p class="text-xs leading-snug">{item.title}</p>
		{#if item.detail}
			<p class="text-muted-foreground truncate font-mono text-[0.7rem] leading-snug">
				{item.detail}
			</p>
		{/if}
	</div>
	{#if onPreview}
		<!-- A chip, not an auto-open. A tool producing something offers a
		     preview; it never takes over the screen mid-answer. -->
		<button
			type="button"
			class="text-muted-foreground hover:text-foreground shrink-0 text-[0.7rem] underline underline-offset-2"
			onclick={onPreview}
		>
			View
		</button>
	{/if}
</li>
