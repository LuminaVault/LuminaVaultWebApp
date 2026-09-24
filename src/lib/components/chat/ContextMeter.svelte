<script lang="ts">
	import type { RouterRoutingEventDTO, RouterUsageDTO } from '#lib/chat/types.js';

	let { routing, usage }: { routing: RouterRoutingEventDTO | null; usage: RouterUsageDTO | null } =
		$props();

	// The denominator may also come from the client's own model catalogue,
	// but a managed tenant has no model to look up — so for them this stays
	// null and no gauge renders, by design.
	const windowTokens = $derived(routing?.contextWindowTokens ?? usage?.contextWindowTokens ?? null);
	const promptTokens = $derived(routing?.promptTokens ?? null);

	// Never inferred from the previous turn's usage. A gauge that moves for
	// reasons the user cannot see is worse than no gauge, because they cannot
	// tell a wrong one from a right one.
	const fraction = $derived(
		promptTokens !== null && windowTokens !== null && windowTokens > 0
			? Math.min(1, promptTokens / windowTokens)
			: null
	);

	const percent = $derived(fraction === null ? null : Math.round(fraction * 100));
	const dropped = $derived(routing?.droppedHistoryTurns ?? 0);
</script>

{#if fraction !== null && percent !== null}
	<div class="flex items-center gap-2" role="status" aria-label={`Context ${percent}% full`}>
		<div class="bg-muted h-1 w-16 overflow-hidden rounded-full">
			<div
				class={`h-full rounded-full ${percent >= 90 ? 'bg-destructive' : 'bg-primary'}`}
				style:width={`${percent}%`}
			></div>
		</div>
		<span class="text-muted-foreground text-[0.65rem] tabular-nums">{percent}%</span>
	</div>
{/if}

{#if dropped > 0}
	<!-- Trimming is otherwise invisible, and a user whose assistant forgot
	     something deserves to know why. -->
	<p class="text-muted-foreground text-[0.65rem]">
		{dropped}
		{dropped === 1 ? 'earlier turn' : 'earlier turns'} dropped to fit
	</p>
{/if}
