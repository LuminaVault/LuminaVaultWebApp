<script lang="ts">
	import DashboardCardShell from '$lib/components/dashboard/DashboardCardShell.svelte';
	import { cardValue } from '$lib/dashboard/card-state';
	import { formatRelativeTime } from '$lib/dashboard/format';
	import type { HomeViewModel } from '$lib/dashboard/home-view-model.svelte';

	let { vm }: { vm: HomeViewModel } = $props();

	const stats = $derived(cardValue(vm.stats));
</script>

<DashboardCardShell title="Brain stats" description="Memory compile activity" state={vm.stats}>
	<div class="grid grid-cols-2 gap-4">
		<div>
			<p class="text-primary text-2xl font-bold tabular-nums">{stats?.memoriesToday ?? '—'}</p>
			<p class="text-muted-foreground text-xs">Memories today</p>
		</div>
		<div>
			<p class="text-2xl font-bold tabular-nums">{stats?.memoriesTotal ?? '—'}</p>
			<p class="text-muted-foreground text-xs">Total memories</p>
		</div>
	</div>
	<p class="text-muted-foreground mt-3 text-xs">
		Last compile: {formatRelativeTime(stats?.lastCompileAt)}
	</p>
</DashboardCardShell>
