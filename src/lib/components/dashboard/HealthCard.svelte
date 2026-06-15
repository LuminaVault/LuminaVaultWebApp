<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import type { HomeViewModel } from '$lib/dashboard/home-view-model.svelte';

	let { vm }: { vm: HomeViewModel } = $props();
</script>

<Card.Root class="border-border/80 bg-card/80 h-full backdrop-blur-sm">
	<Card.Header class="pb-2">
		<Card.Title class="text-base">System status</Card.Title>
		<Card.Description>API health probe</Card.Description>
	</Card.Header>
	<Card.Content class="flex items-center justify-between gap-3">
		<div>
			<p class="text-sm font-medium">{vm.isOnline ? 'Server online' : 'Server unreachable'}</p>
			<p class="text-muted-foreground text-xs">GET /health · 2s timeout</p>
		</div>
		<Badge variant={vm.isOnline ? 'default' : 'destructive'}>
			{vm.isOnline ? 'Online' : 'Offline'}
		</Badge>
	</Card.Content>
</Card.Root>
