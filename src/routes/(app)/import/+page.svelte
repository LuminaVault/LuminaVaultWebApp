<script lang="ts">
	import { resolve as resolveRoute } from '$app/paths';
	import { isAPIError } from '#lib/api/errors.js';
	import { importTextNote, isTextNoteFile, type ImportedNote } from '#lib/capture/capture.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import NotionImportCard from '#lib/components/import/NotionImportCard.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import { completeItem, contentSHA256, uploadChunks } from '#lib/ingest/ingest.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import type { IngestionBatch, IngestionBatchList } from '#lib/parity/types.js';
	import type { components } from '#lib/types/generated/api.js';
	import {
		pendingUploads,
		removePendingUpload,
		savePendingUpload,
		type PendingIngestionUpload
	} from '#lib/ingestion/upload-store.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { telemetry } from '#lib/telemetry/posthog.js';
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { toast } from 'svelte-sonner';

	type IngestionCapabilities = {
		isUserOverride: boolean;
		multimodalIngestion?: 'live' | 'read_only' | 'unsupported' | 'managed';
		ingestionSupportedMimeTypes?: string[];
		ingestionMaxSourceBytes?: number;
		ingestionRemoteSourceURL?: boolean;
	};
	type SpaceDTO = components['schemas']['SpaceDTO'];

	let files = $state<File[]>([]);
	// Markdown and text skip Hermes ingestion (it refuses them) and are written
	// as notes, one upload each.
	let noteFiles = $state<File[]>([]);
	type NoteResult = { name: string; note?: ImportedNote; error?: string };
	let noteResults = $state<NoteResult[]>([]);
	let urlsText = $state('');
	let batches = $state<IngestionBatch[]>([]);
	let working = $state(false);
	let dragging = $state(false);
	let error = $state<string | null>(null);
	let uploadProgress = $state<Record<string, number>>({});
	let capabilities = $state<IngestionCapabilities | null>(null);
	let spaces = $state<SpaceDTO[]>([]);
	let selectedSpaceID = $state('');
	const streamControllers = new SvelteMap<string, AbortController>();

	const urls = $derived(
		urlsText
			.split(/\s+/)
			.map((value) => value.trim())
			.filter(Boolean)
	);
	const totalItems = $derived(files.length + urls.length + noteFiles.length);
	const MAX_NOTE_FILES = 200;
	const captureBlocked = $derived(
		capabilities?.isUserOverride === true && capabilities.multimodalIngestion === 'unsupported'
	);

	onMount(() => {
		selectedSpaceID = localStorage.getItem('lv.ingestion.spaceID') ?? '';
		void Promise.all([refresh(), loadCapabilities(), loadSpaces()]).then(resumePendingUploads);
		const timer = window.setInterval(() => {
			if (batches.some((batch) => batch.state === 'active')) void refresh();
		}, 3_000);
		return () => {
			window.clearInterval(timer);
			for (const controller of streamControllers.values()) controller.abort();
			streamControllers.clear();
		};
	});

	function addFiles(list: FileList | null) {
		if (!list) return;
		const next = [...files];
		const nextNotes = [...noteFiles];
		for (const file of Array.from(list)) {
			if (isTextNoteFile(file.name)) {
				if (!nextNotes.some((c) => c.name === file.name && c.size === file.size))
					nextNotes.push(file);
				continue;
			}
			if (!supports(file)) {
				error = `${file.name} is not supported by the connected Hermes.`;
				continue;
			}
			if (
				capabilities?.ingestionMaxSourceBytes &&
				file.size > capabilities.ingestionMaxSourceBytes
			) {
				error = `${file.name} exceeds the connected Hermes source-size limit.`;
				continue;
			}
			if (!next.some((candidate) => candidate.name === file.name && candidate.size === file.size))
				next.push(file);
		}
		files = next.slice(0, 50);
		if (nextNotes.length > MAX_NOTE_FILES)
			error = `Up to ${MAX_NOTE_FILES} markdown files at a time; the rest were left out.`;
		noteFiles = nextNotes.slice(0, MAX_NOTE_FILES);
	}

	/**
	 * One upload per note, in order. The upload route allows 30 a minute, so a
	 * rate-limit answer waits and tries the same file again rather than failing
	 * the rest of a large drop.
	 */
	async function importNotes(list: File[]) {
		const results: NoteResult[] = [];
		noteResults = [];
		for (const file of list) {
			let result: NoteResult | undefined;
			for (let attempt = 0; !result; attempt++) {
				try {
					result = { name: file.name, note: await importTextNote(file, selectedSpaceID) };
				} catch (cause) {
					if (isAPIError(cause) && cause.kind === 'rateLimited' && attempt < 10) {
						await new Promise((resolve) => {
							setTimeout(resolve, Math.max(cause.retryAfter ?? 0, 5) * 1_000);
						});
						continue;
					}
					result = {
						name: file.name,
						error: cause instanceof Error ? cause.message : 'Could not import this file.'
					};
				}
			}
			results.push(result);
			noteResults = [...results];
		}
		return results;
	}

	function supports(file: File) {
		const patterns = capabilities?.ingestionSupportedMimeTypes;
		if (!patterns?.length) return true;
		const contentType = file.type.toLowerCase();
		return patterns.some((pattern) => {
			const normalized = pattern.toLowerCase();
			return normalized.endsWith('/*')
				? contentType.startsWith(normalized.slice(0, -1))
				: contentType === normalized;
		});
	}

	async function loadCapabilities() {
		try {
			const response = await session.api.request<{ capabilities: IngestionCapabilities }>(
				'/v1/me/hermes/capabilities'
			);
			capabilities = response.capabilities;
		} catch {
			// The server remains the source of truth and returns a precise blocked state.
		}
	}

	async function loadSpaces() {
		try {
			spaces = (await session.api.request<{ spaces: SpaceDTO[] }>('/v1/spaces')).spaces;
			if (selectedSpaceID && !spaces.some((space) => space.id === selectedSpaceID))
				selectedSpaceID = '';
		} catch {
			spaces = [];
		}
	}

	async function refresh() {
		try {
			const response = await session.api.request<IngestionBatchList>(
				parityEndpoints.ingestions.list()
			);
			batches = response.batches;
			for (const batch of batches) {
				if (batch.state === 'active') subscribeToBatch(batch.id);
				else streamControllers.get(batch.id)?.abort();
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not load ingestion batches.';
		}
	}

	function subscribeToBatch(batchID: string) {
		if (streamControllers.has(batchID)) return;
		const controller = new AbortController();
		streamControllers.set(batchID, controller);
		void session.api
			.requestStream(parityEndpoints.ingestions.events(batchID), {
				signal: controller.signal,
				timeoutMs: 15_000,
				onEvent: async () => refresh()
			})
			.catch(() => {
				// The interval remains a polling fallback for proxies without SSE support.
			})
			.finally(() => streamControllers.delete(batchID));
	}

	async function start() {
		if (totalItems === 0) return;
		working = true;
		error = null;
		try {
			if (noteFiles.length) {
				const imported = await importNotes(noteFiles);
				noteFiles = [];
				const failed = imported.filter((r) => r.error).length;
				if (failed) toast.error(`${failed} of ${imported.length} notes could not be imported.`);
				else
					toast.success(
						`${imported.length} ${imported.length === 1 ? 'note' : 'notes'} imported. Chat can use them now.`
					);
			}
			if ((files.length === 0 && urls.length === 0) || captureBlocked) return;
			const fileInputs = await Promise.all(
				files.map(async (file) => ({
					kind: 'file',
					fileName: file.name,
					contentType: file.type || 'application/octet-stream',
					sizeBytes: file.size,
					sha256: await contentSHA256(file)
				}))
			);
			let batch = await session.api.request<IngestionBatch>(parityEndpoints.ingestions.create(), {
				method: 'POST',
				body: {
					spaceID: selectedSpaceID || undefined,
					items: [...fileInputs, ...urls.map((url) => ({ kind: 'url', url }))]
				}
			});
			subscribeToBatch(batch.id);
			if (selectedSpaceID) localStorage.setItem('lv.ingestion.spaceID', selectedSpaceID);
			else localStorage.removeItem('lv.ingestion.spaceID');

			const fileItems = batch.items.filter((item) => item.kind === 'file');
			const uploads: PendingIngestionUpload[] = [];
			for (const [index, file] of files.entries()) {
				const item = fileItems[index];
				if (!item) continue;
				const upload = {
					key: `${batch.id}:${item.id}`,
					batchID: batch.id,
					itemID: item.id,
					chunkSize: batch.chunkSizeBytes,
					file
				};
				await savePendingUpload(upload);
				uploads.push(upload);
			}
			await runUploads(uploads);
			files = [];
			urlsText = '';
			telemetry.captureOnce('web_first_capture', {
				files: files.length,
				urls: urls.length
			});
			toast.success('Capture saved to the vault. Hermes processing started.');
			await refresh();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not start ingestion.';
		} finally {
			working = false;
		}
	}

	async function resumePendingUploads() {
		try {
			await runUploads(await pendingUploads());
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not resume uploads.';
		}
	}

	async function runUploads(uploads: PendingIngestionUpload[]) {
		for (let cursor = 0; cursor < uploads.length; cursor += 3) {
			await Promise.all(uploads.slice(cursor, cursor + 3).map(uploadFile));
		}
		await refresh();
	}

	async function uploadFile(upload: PendingIngestionUpload) {
		const remote = batches
			.flatMap((batch) => batch.items)
			.find((item) => item.id === upload.itemID);
		const uploadedBytes = remote?.uploadedBytes ?? 0;
		await uploadChunks(session.api, {
			batchID: upload.batchID,
			itemID: upload.itemID,
			file: upload.file,
			chunkSize: upload.chunkSize,
			// Resume where the server says it got to, rather than resending.
			startIndex: Math.floor(uploadedBytes / upload.chunkSize),
			onProgress: (percent) => {
				uploadProgress[upload.key] = percent;
			}
		});
		await completeItem(session.api, upload.batchID, upload.itemID);
		await removePendingUpload(upload.key);
		delete uploadProgress[upload.key];
	}

	async function retry(batchID: string, itemID: string) {
		working = true;
		try {
			await session.api.request(parityEndpoints.ingestions.retry(batchID, itemID), {
				method: 'POST'
			});
			await refresh();
		} finally {
			working = false;
		}
	}

	async function cancel(batchID: string, itemID: string) {
		working = true;
		try {
			await session.api.request(parityEndpoints.ingestions.cancel(batchID, itemID), {
				method: 'DELETE'
			});
			await refresh();
		} finally {
			working = false;
		}
	}

	function percentage(uploaded: number, size?: number) {
		return size && size > 0 ? Math.min(100, Math.round((uploaded / size) * 100)) : 0;
	}
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-6">
	<PageHeader
		title="Capture anything"
		description="Save documents, images, audio, video, and web pages. They become searchable memories in your vault."
	/>
	<a
		href={resolveRoute('import/vault')}
		class="flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-card/40 p-4 text-sm transition-colors hover:border-primary"
	>
		<span>
			<span class="font-medium">Moving from Obsidian?</span>
			<span class="text-muted-foreground block"
				>Import a whole vault: folders become Spaces and links keep working.</span
			>
		</span>
		<span aria-hidden="true">→</span>
	</a>
	<NotionImportCard />
	{#if captureBlocked}
		<p
			class="border-destructive/40 bg-destructive/10 text-destructive rounded-xl border p-4 text-sm"
			role="alert"
		>
			Your connected Hermes does not advertise multimodal ingestion with remote source access.
			Upgrade or enable its ingestion API before uploading files.
		</p>
	{/if}

	<section class="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
		<div class="rounded-xl border border-border/70 bg-card/40 p-5">
			<label
				class:border-primary={dragging}
				class="flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border p-8 text-center transition-colors"
				ondragover={(event) => {
					event.preventDefault();
					dragging = true;
				}}
				ondragleave={() => (dragging = false)}
				ondrop={(event) => {
					event.preventDefault();
					dragging = false;
					addFiles(event.dataTransfer?.files ?? null);
				}}
			>
				<span class="text-lg font-medium">Drop files here</span>
				<span class="text-muted-foreground mt-1 text-sm"
					>PDF, image, audio, or video · resumable uploads</span
				>
				<span class="text-muted-foreground mt-1 text-sm"
					>Markdown (.md) and text files become editable notes</span
				>
				<input
					class="sr-only"
					type="file"
					multiple
					accept="application/pdf,image/*,audio/*,video/*,.md,.markdown,.txt,text/markdown,text/plain"
					onchange={(event) => addFiles(event.currentTarget.files)}
				/>
			</label>
			{#if noteFiles.length}
				<div class="mt-4 grid gap-2" data-testid="note-files">
					{#each noteFiles as file (file.name + file.size)}
						<div class="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
							<span class="truncate">{file.name}</span><span class="text-muted-foreground"
								>note · {(file.size / 1_024).toFixed(0)} KB</span
							>
						</div>
					{/each}
				</div>
			{/if}
			{#if files.length}
				<div class="mt-4 grid gap-2">
					{#each files as file (file.name + file.size)}
						<div class="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
							<span class="truncate">{file.name}</span><span class="text-muted-foreground"
								>{(file.size / 1_048_576).toFixed(1)} MB</span
							>
						</div>
					{/each}
				</div>
			{/if}
		</div>

		<div class="flex flex-col rounded-xl border border-border/70 bg-card/40 p-5">
			<label class="text-sm font-medium" for="capture-space">Save to Space</label>
			<select
				id="capture-space"
				class="border-input bg-background mt-2 rounded-lg border px-3 py-2 text-sm"
				bind:value={selectedSpaceID}
			>
				<option value="">Inbox</option>
				{#each spaces as space (space.id)}
					<option value={space.id}>{space.name}</option>
				{/each}
			</select>
			<label class="text-sm font-medium" for="urls">Web pages</label>
			<textarea
				id="urls"
				class="border-input bg-background mt-2 min-h-36 flex-1 rounded-lg border p-3 text-sm"
				bind:value={urlsText}
				placeholder="Paste one or more URLs"></textarea>
			<Button
				class="mt-4"
				disabled={working || totalItems === 0 || (captureBlocked && noteFiles.length === 0)}
				onclick={() => void start()}
			>
				{working
					? 'Saving and processing…'
					: `Capture ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
			</Button>
			{#if error}<p class="text-destructive mt-3 text-sm" role="alert">{error}</p>{/if}
		</div>
	</section>

	{#if noteResults.length}
		<section class="flex flex-col gap-3" aria-labelledby="imported-notes">
			<h2 id="imported-notes" class="text-lg font-semibold">Imported notes</h2>
			<div class="grid gap-2">
				{#each noteResults as result, index (index)}
					<article class="rounded-lg border border-border/60 p-3 text-sm">
						<p class="truncate font-medium">{result.name}</p>
						{#if result.note}
							<p class="text-muted-foreground text-xs">
								Saved as
								<a class="underline" href={`/vault?path=${encodeURIComponent(result.note.path)}`}
									>{result.note.path}</a
								>{#if result.note.renamed}
									· renamed, a note with that name already existed or the name had characters the
									vault does not allow{/if}
							</p>
						{:else}
							<p class="text-destructive mt-1" role="alert">{result.error}</p>
						{/if}
					</article>
				{/each}
			</div>
		</section>
	{/if}

	<section class="flex flex-col gap-3">
		<div class="flex items-center justify-between">
			<h2 class="text-lg font-semibold">Processing</h2>
			<Button variant="outline" disabled={working} onclick={() => void refresh()}>Refresh</Button>
		</div>
		{#if batches.length === 0}
			<p class="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
				No captures yet.
			</p>
		{/if}
		{#each batches as batch (batch.id)}
			<div class="rounded-xl border border-border/70 bg-card/40 p-4">
				<div class="mb-3 flex items-center justify-between">
					<span class="font-medium">{batch.total} items</span><span
						class="text-muted-foreground text-sm"
						>{batch.state} · {batch.completed}/{batch.total} complete</span
					>
				</div>
				<div class="grid gap-2">
					{#each batch.items as item (item.id)}
						<article class="rounded-lg border border-border/60 p-3">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="min-w-0">
									<p class="truncate font-medium">{item.fileName ?? item.url ?? item.id}</p>
									<p class="text-muted-foreground text-xs">{item.state.replaceAll('_', ' ')}</p>
								</div>
								<div class="flex gap-2">
									{#if item.state === 'failed' || item.state === 'blocked_capability'}<Button
											size="sm"
											variant="outline"
											disabled={working}
											onclick={() => void retry(batch.id, item.id)}>Retry</Button
										>{/if}
									{#if !['completed', 'cancelled'].includes(item.state)}<Button
											size="sm"
											variant="ghost"
											disabled={working}
											onclick={() => void cancel(batch.id, item.id)}>Cancel</Button
										>{/if}
								</div>
							</div>
							{#if item.state === 'awaiting_upload'}<progress
									class="mt-3 h-2 w-full"
									max="100"
									value={uploadProgress[`${batch.id}:${item.id}`] ??
										percentage(item.uploadedBytes, item.sizeBytes)}
									aria-label={`Upload progress for ${item.fileName}`}
								></progress>{/if}
							{#if item.summary}<p class="mt-3 text-sm">{item.summary}</p>{/if}
							{#if item.credibility}<div class="mt-3 rounded-lg bg-muted/40 p-3 text-sm">
									<strong>Source credibility: {item.credibility.score ?? 'N/A'}</strong>
									<p class="text-muted-foreground mt-1">{item.credibility.rationale}</p>
								</div>{/if}
							{#if item.error}<p class="text-destructive mt-2 text-sm" role="alert">
									{item.error}
								</p>{/if}
						</article>
					{/each}
				</div>
			</div>
		{/each}
	</section>
</div>
