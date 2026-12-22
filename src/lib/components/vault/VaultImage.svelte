<script lang="ts">
	/** An image file opened from the vault's list. */
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { session } from '#lib/stores/session.svelte.js';

	let { path }: { path: string } = $props();

	let url = $state<string | null>(null);
	let error = $state<string | null>(null);

	$effect(() => {
		let stopped = false;
		let made: string | null = null;
		url = null;
		error = null;
		session.api
			.requestBlob(parityEndpoints.vault.file(path))
			.then((blob) => {
				if (!stopped) url = made = URL.createObjectURL(blob);
			})
			.catch((cause: unknown) => {
				if (stopped) return;
				error = isAPIError(cause) ? apiErrorMessage(cause) : 'Could not load this image.';
			});
		return () => {
			stopped = true;
			if (made) URL.revokeObjectURL(made);
		};
	});
</script>

{#if error}
	<p class="text-destructive text-sm" role="alert">{error}</p>
{:else if url}
	<img
		src={url}
		alt={path.split('/').pop()}
		class="max-w-full rounded-md"
		onerror={() => (error = 'This browser cannot show this image.')}
	/>
{:else}
	<p class="text-muted-foreground text-sm">Loading image…</p>
{/if}
