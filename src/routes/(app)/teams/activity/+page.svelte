<script lang="ts">
	import { onMount } from 'svelte';
	import { decodeHvJson } from '$lib/api/json-keys';
	import { session } from '$lib/stores/session.svelte';
	import { teamsStore } from '$lib/teams/teams.svelte';
	import type { VaultActivity } from '$lib/teams/types';

	onMount(() => {
		const vault = teamsStore.activeVault;
		if (!vault) return;
		const controller = new AbortController();
		void teamsStore.loadActivity(vault.id);
		void session.api.requestStream(`/v1/vaults/${vault.id}/activity/stream`, {
			signal: controller.signal,
			timeoutMs: 24 * 60 * 60 * 1000,
			onEvent: (bytes) => {
				const event = decodeHvJson<VaultActivity>(new TextDecoder().decode(bytes));
				teamsStore.activity = [
					event,
					...teamsStore.activity.filter((item) => item.id !== event.id)
				];
			}
		});
		const fallback = window.setInterval(() => void teamsStore.loadActivity(vault.id), 5000);
		return () => {
			controller.abort();
			window.clearInterval(fallback);
		};
	});

	function label(action: string): string {
		return action.replaceAll('.', ' ');
	}
</script>

<div class="mx-auto max-w-4xl">
	<h1 class="text-2xl font-semibold">Activity</h1>
	<p class="text-muted-foreground mt-1 text-sm">
		Metadata-only changes in {teamsStore.activeVault?.name ?? 'this vault'}.
	</p>
	<div class="mt-6 space-y-3">
		{#each teamsStore.activity as event (event.id)}
			<article class="border-border flex gap-4 rounded-xl border p-4">
				<div
					class="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full font-semibold"
				>
					{event.actorName.slice(0, 1).toUpperCase()}
				</div>
				<div class="min-w-0">
					<p>
						<strong>{event.actorName}</strong>
						{label(event.action)}
						<span class="text-primary">{event.targetTitle ?? event.targetType}</span>
					</p>
					<time class="text-muted-foreground text-sm" datetime={event.createdAt}
						>{new Date(event.createdAt).toLocaleString()}</time
					>
				</div>
			</article>
		{:else}
			<p class="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
				No shared activity yet.
			</p>
		{/each}
	</div>
</div>
