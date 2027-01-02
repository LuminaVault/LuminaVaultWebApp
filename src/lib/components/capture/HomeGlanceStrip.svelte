<script lang="ts">
	/**
	 * Background indexing status.
	 * Renders only a quiet, non-blocking indicator while indexing is active;
	 * no manual "Sync & Learn" backlog CTA is shown to users.
	 */
	import type { HomeGlance } from '#lib/home/home-glance.svelte.js';

	let {
		glance
	}: { glance: HomeGlance; onsynced?: () => void } = $props();
</script>

{#if glance.syncing}
	<div class="text-muted-foreground flex items-center gap-2 text-xs" role="status" aria-live="polite">
		<span class="bg-primary/70 size-1.5 animate-pulse rounded-full" aria-hidden="true"></span>
		<span>Indexing recent notes in the background…</span>
	</div>
{/if}
