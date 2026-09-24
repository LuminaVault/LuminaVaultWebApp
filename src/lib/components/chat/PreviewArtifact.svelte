<script lang="ts">
	import { session } from '#lib/stores/session.svelte.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import type { HermesArtifact } from '#lib/api/hermes-artifacts.js';
	import { ExternalLink } from '@lucide/svelte';

	let { id }: { id: string } = $props();

	let artifact = $state<HermesArtifact | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	$effect(() => {
		const wanted = id;
		loading = true;
		error = null;
		artifact = null;
		session.api
			.request<HermesArtifact>(`/v1/hermes/artifacts/${encodeURIComponent(wanted)}`)
			.then((value) => {
				// Guard against a response for a target the rail has left.
				if (wanted !== id) return;
				artifact = value;
			})
			.catch((err: unknown) => {
				if (wanted !== id) return;
				error = err instanceof Error ? err.message : 'Could not load this artifact.';
			})
			.finally(() => {
				if (wanted === id) loading = false;
			});
	});
</script>

<StatePanel {loading} {error}>
	{#if artifact}
		<div class="space-y-3">
			<p class="text-xs font-medium">{artifact.label}</p>
			{#if artifact.kind === 'image'}
				<!-- Artifacts are harvested references, not stored bytes, so the
				     image is loaded from wherever Hermes put it. It may 404 if
				     the agent's box has moved on; the alt text carries the
				     label so the row still says what it was. -->
				<img
					src={artifact.href}
					alt={artifact.label}
					class="border-border/60 w-full rounded-lg border"
					loading="lazy"
				/>
			{:else}
				<p class="text-muted-foreground break-all font-mono text-[0.7rem]">{artifact.value}</p>
			{/if}
			{#if artifact.href}
				<a
					href={artifact.href}
					target="_blank"
					rel="noopener noreferrer external"
					class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-[0.7rem] underline underline-offset-2"
				>
					<ExternalLink class="size-3" aria-hidden="true" />
					Open
				</a>
			{/if}
		</div>
	{/if}
</StatePanel>
