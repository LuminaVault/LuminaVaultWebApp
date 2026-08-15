<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type {
		Achievement,
		AchievementsListResponse,
		AchievementsRecentResponse
	} from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { RefreshCw } from '@lucide/svelte';

	let achievements = $state<Achievement[]>([]);
	let recent = $state<Achievement[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const unlocked = $derived(achievements.filter((item) => item.unlockedAt).length);

	async function load() {
		loading = true;
		error = null;
		try {
			const [listResponse, recentResponse] = await Promise.all([
				session.api.request<AchievementsListResponse>(parityEndpoints.system.achievements()),
				session.api.request<AchievementsRecentResponse>('/v1/achievements/recent')
			]);
			achievements = listResponse.achievements ?? [];
			recent = recentResponse.unlocks ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load achievements.';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-6">
	<PageHeader
		title="Achievements"
		description="Player-profile achievements and recent unlocks matching the iOS Home HUD."
		endpoints={['GET /v1/achievements', 'GET /v1/achievements/recent']}
	>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<StatePanel {loading} {error} empty={achievements.length === 0} onRetry={() => void load()}>
		<div class="grid gap-3 sm:grid-cols-3">
			<MetricTile label="Achievements" value={achievements.length} />
			<MetricTile label="Unlocked" value={unlocked} />
			<MetricTile label="Recent" value={recent.length} />
		</div>

		<div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
			{#each achievements as item (item.key)}
				<article class="rounded-lg border border-border/70 bg-card/40 p-4">
					<div class="flex items-start justify-between gap-3">
						<div>
							<h2 class="font-medium">{item.title}</h2>
							<p class="text-muted-foreground mt-1 text-sm">
								{item.description ?? 'No description'}
							</p>
						</div>
						<Badge variant={item.unlockedAt ? 'secondary' : 'outline'}
							>{item.unlockedAt ? 'Unlocked' : 'Locked'}</Badge
						>
					</div>
					{#if item.targetCount}
						<p class="text-muted-foreground mt-3 text-xs">
							{item.progressCount ?? 0}/{item.targetCount}
						</p>
					{/if}
					{#if item.unlockedAt}
						<p class="text-muted-foreground mt-2 text-xs">
							Unlocked {formatDateTime(item.unlockedAt)}
						</p>
					{/if}
				</article>
			{/each}
		</div>
	</StatePanel>
</div>
