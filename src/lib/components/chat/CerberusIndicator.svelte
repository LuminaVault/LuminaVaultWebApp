<script lang="ts">
	import type { RouterRoutingEventDTO, RouterUsageDTO } from '#lib/chat/types.js';
	import { GitBranch, LoaderCircle } from '@lucide/svelte';

	let { routing, usage }: { routing: RouterRoutingEventDTO; usage: RouterUsageDTO | null } =
		$props();

	// Managed tenants get a scrubbed event: no routes, generic displayLabel.
	// Never reconstruct provider/model identity client-side.
	const routeLabel = $derived(
		routing.displayLabel && routing.activeRoutes.length === 0
			? routing.displayLabel
			: routing.strategy === 'ensemble'
				? `${routing.activeRoutes.length} models`
				: routing.activeRoutes[0]
					? `${routing.activeRoutes[0].provider} · ${routing.activeRoutes[0].model}`
					: 'Selecting model'
	);
	const cost = $derived(
		((usage?.estimatedCostUsdMicros ?? 0) / 1_000_000).toLocaleString(undefined, {
			style: 'currency',
			currency: 'USD',
			maximumFractionDigits: 4
		})
	);
</script>

<div
	class="border-primary/30 bg-primary/5 flex items-center gap-3 rounded-xl border px-3 py-2"
	role="status"
	aria-label={`Cerberus profile ${routing.profileName}, ${routing.taskType} task, ${routeLabel}`}
>
	<GitBranch class="text-primary size-4 shrink-0" aria-hidden="true" />
	<div class="min-w-0 flex-1">
		<p class="text-muted-foreground text-[0.65rem] font-semibold uppercase tracking-[0.18em]">
			Cerberus · {routing.profileName} · {routing.taskType}
		</p>
		<p class="truncate text-xs">{routeLabel}</p>
	</div>
	{#if usage}
		<div class="text-muted-foreground text-right text-[0.65rem] tabular-nums">
			<p>{usage.tokensIn + usage.tokensOut} tokens</p>
			<p>{cost} · {usage.latencyMs} ms</p>
		</div>
	{:else}
		<LoaderCircle
			class="text-primary size-4 animate-spin motion-reduce:animate-none"
			aria-label="Routing"
		/>
	{/if}
</div>
