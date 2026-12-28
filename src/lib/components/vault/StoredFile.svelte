<script lang="ts">
	/** A PDF, recording or video opened from the vault's list. */
	import { errorReason } from '#lib/api/errors.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { fileKind, mediaType } from '#lib/vault/file-kind.js';
	import { saveBlob } from '#lib/vault/save-blob.js';
	import { Download } from '@lucide/svelte';

	let { path }: { path: string } = $props();

	const name = $derived(path.split('/').pop() ?? path);
	const kind = $derived(fileKind(path));
	// A video can be very large, so it is only fetched to be downloaded.
	const shown = $derived(kind === 'audio' || (kind === 'pdf' && navigator.pdfViewerEnabled));

	let blob: Blob | null = null;
	let url = $state<string | null>(null);
	let error = $state<string | null>(null);
	let saving = $state(false);

	async function load(target: string): Promise<Blob> {
		const loaded = await session.api.requestBlob(parityEndpoints.vault.file(target));
		// Typed from the name, not the response: a frame must never be handed a
		// page to run.
		return new Blob([loaded], { type: mediaType(target) });
	}

	$effect(() => {
		const target = path;
		let stopped = false;
		let made: string | null = null;
		blob = null;
		url = null;
		error = null;
		if (shown) {
			load(target)
				.then((loaded) => {
					if (stopped) return;
					blob = loaded;
					url = made = URL.createObjectURL(loaded);
				})
				.catch((cause: unknown) => {
					if (!stopped) error = errorReason(cause, 'Could not load this file.');
				});
		}
		return () => {
			stopped = true;
			if (made) URL.revokeObjectURL(made);
		};
	});

	async function download() {
		const filename = name;
		saving = true;
		error = null;
		try {
			saveBlob(blob ?? (await load(path)), filename);
		} catch (cause) {
			error = errorReason(cause, 'Could not download this file.');
		} finally {
			saving = false;
		}
	}
</script>

<div class="space-y-3">
	{#if url && kind === 'pdf'}
		<!-- The page fills the width; the viewer's own page list starts closed. -->
		<iframe
			src="{url}#navpanes=0&view=FitH"
			title={name}
			class="h-[34rem] w-full rounded-md border-0"
		></iframe>
	{:else if url}
		<audio
			src={url}
			controls
			aria-label={name}
			class="w-full"
			onerror={() => (error = 'This browser cannot play this file.')}
		></audio>
	{:else if shown && !error}
		<p class="text-muted-foreground text-sm">Loading file…</p>
	{:else if kind === 'pdf' && !error}
		<p class="text-muted-foreground text-sm">This browser cannot show PDFs.</p>
	{/if}
	{#if error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}
	<Button
		variant="outline"
		size="sm"
		class="gap-1"
		aria-label="Download {name}"
		disabled={saving}
		onclick={() => void download()}
	>
		<Download class="size-3.5" />
		{saving ? 'Downloading…' : 'Download'}
	</Button>
</div>
