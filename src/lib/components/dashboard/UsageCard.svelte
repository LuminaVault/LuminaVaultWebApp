<script lang="ts">
	import DashboardCardShell from '$lib/components/dashboard/DashboardCardShell.svelte';
	import { cardValue } from '$lib/dashboard/card-state';
	import { formatCostCents, formatTokenCount } from '$lib/dashboard/format';
	import type { HomeViewModel } from '$lib/dashboard/home-view-model.svelte';

	let { vm }: { vm: HomeViewModel } = $props();

	const usage = $derived(cardValue(vm.usage));
	const totalTokens = $derived(
		usage ? usage.llmTokensIn + usage.llmTokensOut + usage.embeddingTokens : 0
	);
</script>

<DashboardCardShell title="Usage" description="Month to date" state={vm.usage}>
	<div class="grid grid-cols-2 gap-4">
		<div>
			<p class="text-accent text-2xl font-bold tabular-nums">{formatTokenCount(totalTokens)}</p>
			<p class="text-muted-foreground text-xs">Total tokens</p>
		</div>
		<div>
			<p class="text-2xl font-bold tabular-nums">
				{formatCostCents(usage?.estimatedCostCents ?? 0)}
			</p>
			<p class="text-muted-foreground text-xs">Est. cost</p>
		</div>
	</div>
	<p class="text-muted-foreground mt-3 text-xs">
		{usage?.sessionsCount ?? 0} sessions this period
	</p>
</DashboardCardShell>
