<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import type { IngestionBatch, IngestionBatchList } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	let files = $state<File[]>([]);
	let urlsText = $state('');
	let batches = $state<IngestionBatch[]>([]);
	let working = $state(false);
	let dragging = $state(false);
	let error = $state<string | null>(null);

	const urls = $derived(urlsText.split(/\s+/).map((value) => value.trim()).filter(Boolean));
	const totalItems = $derived(files.length + urls.length);

	onMount(() => { void refresh(); });

	function addFiles(list: FileList | null) {
		if (!list) return;
		const next = [...files];
		for (const file of Array.from(list)) {
			if (!next.some((candidate) => candidate.name === file.name && candidate.size === file.size)) next.push(file);
		}
		files = next.slice(0, 50);
	}

	async function refresh() {
		try {
			const response = await session.api.request<IngestionBatchList>(parityEndpoints.ingestions.list());
			batches = response.batches;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not load ingestion batches.';
		}
	}

	async function start() {
		if (totalItems === 0) return;
		working = true;
		error = null;
		try {
			let batch = await session.api.request<IngestionBatch>(parityEndpoints.ingestions.create(), {
				method: 'POST',
				body: {
					items: [
						...files.map((file) => ({ kind: 'file', fileName: file.name, contentType: file.type || 'application/octet-stream', sizeBytes: file.size })),
						...urls.map((url) => ({ kind: 'url', url }))
					]
				}
			});

			for (const file of files) {
				const item = batch.items.find((candidate) => candidate.fileName === file.name && candidate.sizeBytes === file.size && candidate.state === 'awaiting_upload');
				if (!item) continue;
				for (let offset = 0, index = 0; offset < file.size; offset += batch.chunkSizeBytes, index += 1) {
					const chunk = file.slice(offset, Math.min(file.size, offset + batch.chunkSizeBytes));
					await session.api.request(parityEndpoints.ingestions.chunk(batch.id, item.id, index), {
						method: 'PUT', rawBody: chunk, headers: { 'Content-Type': 'application/octet-stream' }
					});
				}
				batch = await session.api.request<IngestionBatch>(parityEndpoints.ingestions.complete(batch.id, item.id), { method: 'POST' });
			}
			files = [];
			urlsText = '';
			toast.success('Capture saved to the vault. Hermes processing started.');
			await refresh();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not start ingestion.';
		} finally {
			working = false;
		}
	}

	async function retry(batchID: string, itemID: string) {
		working = true;
		try {
			await session.api.request(parityEndpoints.ingestions.retry(batchID, itemID), { method: 'POST' });
			await refresh();
		} finally { working = false; }
	}

	async function cancel(batchID: string, itemID: string) {
		working = true;
		try {
			await session.api.request(parityEndpoints.ingestions.cancel(batchID, itemID), { method: 'DELETE' });
			await refresh();
		} finally { working = false; }
	}

	function percentage(uploaded: number, size?: number) {
		return size && size > 0 ? Math.min(100, Math.round(uploaded / size * 100)) : 0;
	}
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-6">
	<PageHeader title="Capture anything" description="Save documents, images, audio, video, and web pages. Hermes turns them into searchable vault memories." endpoints={['POST /v1/ingestions', 'PUT /v1/ingestions/{batchID}/items/{itemID}/chunks/{index}', 'GET /v1/ingestions']} />

	<section class="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
		<div class="rounded-xl border border-border/70 bg-card/40 p-5">
			<label
				class:border-primary={dragging}
				class="flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border p-8 text-center transition-colors"
				ondragover={(event) => { event.preventDefault(); dragging = true; }}
				ondragleave={() => dragging = false}
				ondrop={(event) => { event.preventDefault(); dragging = false; addFiles(event.dataTransfer?.files ?? null); }}
			>
				<span class="text-lg font-medium">Drop files here</span>
				<span class="text-muted-foreground mt-1 text-sm">PDF, image, audio, or video · resumable uploads</span>
				<input class="sr-only" type="file" multiple accept="application/pdf,image/*,audio/*,video/*" onchange={(event) => addFiles(event.currentTarget.files)} />
			</label>
			{#if files.length}
				<div class="mt-4 grid gap-2">
					{#each files as file (file.name + file.size)}
						<div class="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
							<span class="truncate">{file.name}</span><span class="text-muted-foreground">{(file.size / 1_048_576).toFixed(1)} MB</span>
						</div>
					{/each}
				</div>
			{/if}
		</div>

		<div class="flex flex-col rounded-xl border border-border/70 bg-card/40 p-5">
			<label class="text-sm font-medium" for="urls">Web pages</label>
			<textarea id="urls" class="border-input bg-background mt-2 min-h-36 flex-1 rounded-lg border p-3 text-sm" bind:value={urlsText} placeholder="Paste one or more URLs"></textarea>
			<Button class="mt-4" disabled={working || totalItems === 0} onclick={() => void start()}>
				{working ? 'Saving and processing…' : `Capture ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
			</Button>
			{#if error}<p class="text-destructive mt-3 text-sm" role="alert">{error}</p>{/if}
		</div>
	</section>

	<section class="flex flex-col gap-3">
		<div class="flex items-center justify-between"><h2 class="text-lg font-semibold">Processing</h2><Button variant="outline" disabled={working} onclick={() => void refresh()}>Refresh</Button></div>
		{#if batches.length === 0}
			<p class="text-muted-foreground rounded-xl border border-dashed p-8 text-center">No captures yet.</p>
		{/if}
		{#each batches as batch (batch.id)}
			<div class="rounded-xl border border-border/70 bg-card/40 p-4">
				<div class="mb-3 flex items-center justify-between"><span class="font-medium">{batch.total} items</span><span class="text-muted-foreground text-sm">{batch.state} · {batch.completed}/{batch.total} complete</span></div>
				<div class="grid gap-2">
					{#each batch.items as item (item.id)}
						<article class="rounded-lg border border-border/60 p-3">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="min-w-0"><p class="truncate font-medium">{item.fileName ?? item.url ?? item.id}</p><p class="text-muted-foreground text-xs">{item.state.replaceAll('_', ' ')}</p></div>
								<div class="flex gap-2">
									{#if item.state === 'failed' || item.state === 'blocked_capability'}<Button size="sm" variant="outline" disabled={working} onclick={() => void retry(batch.id, item.id)}>Retry</Button>{/if}
									{#if !['completed', 'cancelled'].includes(item.state)}<Button size="sm" variant="ghost" disabled={working} onclick={() => void cancel(batch.id, item.id)}>Cancel</Button>{/if}
								</div>
							</div>
							{#if item.state === 'awaiting_upload'}<progress class="mt-3 h-2 w-full" max="100" value={percentage(item.uploadedBytes, item.sizeBytes)} aria-label={`Upload progress for ${item.fileName}`}></progress>{/if}
							{#if item.summary}<p class="mt-3 text-sm">{item.summary}</p>{/if}
							{#if item.credibility}<div class="mt-3 rounded-lg bg-muted/40 p-3 text-sm"><strong>Source credibility: {item.credibility.score ?? 'N/A'}</strong><p class="text-muted-foreground mt-1">{item.credibility.rationale}</p></div>{/if}
							{#if item.error}<p class="text-destructive mt-2 text-sm" role="alert">{item.error}</p>{/if}
						</article>
					{/each}
				</div>
			</div>
		{/each}
	</section>
</div>
