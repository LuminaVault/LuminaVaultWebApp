<script lang="ts">
	import { Brain, MessageCircle, Trophy, Zap } from '@lucide/svelte';
	import DashboardCardShell from './DashboardCardShell.svelte';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import type { ActivityFeedItemDTO } from '#lib/dashboard/home-view-model.svelte.js';

	let {
		items = [],
		loading = false
	}: {
		items?: ActivityFeedItemDTO[];
		loading?: boolean;
	} = $props();

	const icons = {
		conversation: MessageCircle,
		memory: Brain,
		achievement: Trophy,
		skillRun: Zap
	} as const;
</script>

<DashboardCardShell title="Recent activity" {loading} skeletonRows={3}>
	{#if items.length === 0}
		<p class="text-muted-foreground text-sm">
			Nothing yet — chat with Lumina or capture a note and it shows up here.
		</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each items as item (item.id)}
				{@const Icon = icons[item.kind] ?? Zap}
				<li class="border-border/50 flex items-start gap-3 border-b pb-3 last:border-0 last:pb-0">
					<Icon class="text-primary mt-0.5 size-4 shrink-0" />
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-medium">{item.title}</p>
						{#if item.subtitle}
							<p class="text-muted-foreground truncate text-xs">{item.subtitle}</p>
						{/if}
					</div>
					<span class="text-muted-foreground shrink-0 text-xs tabular-nums">
						{formatRelativeTime(item.occurredAt)}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</DashboardCardShell>
