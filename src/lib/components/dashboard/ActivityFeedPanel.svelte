<script lang="ts">
	import { Brain, MessageCircle, Trophy, Zap } from '@lucide/svelte';
	import { formatRelativeTime } from '$lib/dashboard/format';
	import type { ActivityFeedItemDTO } from '$lib/dashboard/home-view-model.svelte';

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

<section class="lv-glass-card h-full p-5">
	<div class="mb-3 flex items-center justify-between gap-2">
		<p class="text-primary text-[11px] font-bold tracking-[0.16em]">RECENT ACTIVITY</p>
	</div>

	{#if loading}
		<div class="space-y-2 animate-pulse" aria-busy="true">
			<div class="bg-muted/40 h-9 rounded-lg"></div>
			<div class="bg-muted/40 h-9 rounded-lg"></div>
			<div class="bg-muted/40 h-9 rounded-lg"></div>
		</div>
	{:else if items.length === 0}
		<p class="text-muted-foreground text-sm">
			Nothing yet — chat with Lumina or capture a note and it shows up here.
		</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each items as item (item.id)}
				{@const Icon = icons[item.kind] ?? Zap}
				<li
					class="border-border/50 flex items-start gap-3 border-b pb-3 last:border-0 last:pb-0"
				>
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
</section>
