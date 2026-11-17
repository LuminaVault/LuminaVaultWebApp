<script lang="ts">
	import type {
		LiveParallelOutput,
		ParallelExecutionStatusDTO,
		ParallelStrategyDTO
	} from '#lib/chat/types.js';
	import { CheckCircle2, CircleDashed, TriangleAlert, XCircle } from '@lucide/svelte';

	let {
		outputs,
		strategy,
		status
	}: {
		outputs: LiveParallelOutput[];
		strategy: ParallelStrategyDTO;
		status: ParallelExecutionStatusDTO | null;
	} = $props();

	const perspectives = $derived(outputs.filter((output) => output.stage !== 'synthesis'));

	function icon(outcome: ParallelExecutionStatusDTO) {
		if (outcome === 'completed') return CheckCircle2;
		if (outcome === 'failed' || outcome === 'cancelled') return XCircle;
		if (outcome === 'degraded') return TriangleAlert;
		return CircleDashed;
	}
</script>

<details class="border-primary/25 bg-card/55 rounded-2xl border" open={status === 'running'}>
	<summary
		class="hover:bg-muted/40 flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3"
	>
		<div>
			<p class="text-sm font-semibold">Model perspectives</p>
			<p class="text-muted-foreground text-xs">
				{strategy} · {perspectives.length} responses · {status ?? 'running'}
			</p>
		</div>
		<span class="bg-primary/10 text-primary rounded-full px-2 py-1 text-[11px] font-semibold"
			>Compare</span
		>
	</summary>
	<div class="grid gap-3 border-t p-3 md:grid-cols-2 xl:grid-cols-3">
		{#each perspectives as output (output.id)}
			{@const StatusIcon = icon(output.status)}
			<article class="border-border bg-background/60 min-w-0 rounded-xl border p-4">
				<header class="flex items-start justify-between gap-3">
					<div class="min-w-0">
						<h3 class="truncate text-sm font-semibold">{output.role}</h3>
						<p class="text-muted-foreground truncate text-xs">
							{output.provider ?? 'provider'} · {output.model ?? 'model'}
						</p>
					</div>
					<StatusIcon class="text-primary size-4 shrink-0" aria-label={output.status} />
				</header>
				{#if output.content}
					<p class="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{output.content}</p>
				{:else}
					<p class="text-muted-foreground mt-4 animate-pulse text-sm">Waiting for first token…</p>
				{/if}
			</article>
		{/each}
	</div>
</details>
