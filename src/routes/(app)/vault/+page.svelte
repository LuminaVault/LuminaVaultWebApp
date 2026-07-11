<script lang="ts">
	import { onMount } from 'svelte';
	import MarkdownContent from '$lib/components/chat/MarkdownContent.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatBytes, formatDateTime, truncateMiddle } from '$lib/parity/format';
	import type { VaultFile, VaultListResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { Download, RefreshCw, Search } from '@lucide/svelte';

	let files = $state<VaultFile[]>([]);
	let selected = $state<VaultFile | null>(null);
	let body = $state('');
	let query = $state('');
	let loading = $state(true);
	let reading = $state(false);
	let error = $state<string | null>(null);
	let readError = $state<string | null>(null);

	const totalBytes = $derived(files.reduce((sum, file) => sum + (file.sizeBytes ?? 0), 0));
	const markdownFiles = $derived(files.filter((file) => file.contentType.includes('markdown') || file.path.endsWith('.md')).length);

	async function loadFiles() {
		loading = true;
		error = null;
		try {
			const response = await session.api.request<VaultListResponse>(
				parityEndpoints.vault.files({ q: query.trim() || undefined, limit: 100 })
			);
			files = response.files ?? [];
			if (selected && !files.some((file) => file.path === selected?.path)) {
				selected = null;
				body = '';
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load vault files.';
		} finally {
			loading = false;
		}
	}

	async function readFile(file: VaultFile) {
		selected = file;
		body = '';
		readError = null;
		reading = true;
		try {
			body = await session.api.requestText(parityEndpoints.vault.file(file.path));
		} catch (err) {
			readError = err instanceof Error ? err.message : 'Could not read this file.';
		} finally {
			reading = false;
		}
	}

	onMount(() => {
		void loadFiles();
	});
</script>

<div class="mx-auto flex max-w-7xl flex-col gap-6">
	<PageHeader
		title="Vault"
		description="Desktop file browser for the same vault notes used by Spaces, Think attachments, imports, and memory grounding."
		endpoints={['GET /v1/vault/files', 'GET /v1/vault/files/{path}', 'GET /v1/vault/export']}
	>
		<Button variant="outline" size="sm" class="gap-1" href={parityEndpoints.vault.export()}>
			<Download class="size-3.5" />
			Export
		</Button>
		<Button variant="outline" size="sm" class="gap-1" onclick={() => void loadFiles()} disabled={loading}>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<div class="grid gap-3 sm:grid-cols-3">
		<MetricTile label="Files" value={files.length} />
		<MetricTile label="Markdown notes" value={markdownFiles} />
		<MetricTile label="Stored bytes" value={formatBytes(totalBytes)} />
	</div>

	<form class="flex max-w-xl gap-2" onsubmit={(event) => { event.preventDefault(); void loadFiles(); }}>
		<Input placeholder="Search paths" bind:value={query} />
		<Button type="submit" class="gap-1">
			<Search class="size-3.5" />
			Search
		</Button>
	</form>

	<StatePanel {loading} {error} empty={files.length === 0} emptyTitle="No vault files found" onRetry={() => void loadFiles()}>
		<div class="grid min-h-[36rem] gap-4 lg:grid-cols-[minmax(18rem,24rem)_1fr]">
			<div class="border-border/70 bg-card/30 overflow-hidden rounded-lg border">
				<div class="border-b border-border/70 px-3 py-2 text-xs font-medium text-muted-foreground">
					{files.length} files
				</div>
				<div class="max-h-[40rem] overflow-auto">
					{#each files as file (file.id)}
						<button
							type="button"
							class="hover:bg-muted/40 flex w-full flex-col gap-1 border-b border-border/40 px-3 py-3 text-left transition-colors {selected?.path === file.path
								? 'bg-primary/10 text-primary'
								: ''}"
							onclick={() => void readFile(file)}
						>
							<span class="truncate text-sm font-medium">{truncateMiddle(file.path, 54)}</span>
							<span class="text-muted-foreground text-xs">{formatBytes(file.sizeBytes)} · {formatDateTime(file.createdAt)}</span>
						</button>
					{/each}
				</div>
			</div>

			<div class="border-border/70 bg-card/40 min-w-0 rounded-lg border">
				{#if selected}
					<div class="border-b border-border/70 px-4 py-3">
						<p class="truncate font-medium">{selected.path}</p>
						<p class="text-muted-foreground text-xs">{selected.contentType} · {formatBytes(selected.sizeBytes)}</p>
					</div>
					<div class="max-h-[40rem] overflow-auto p-4">
						{#if reading}
							<p class="text-muted-foreground text-sm">Loading file…</p>
						{:else if readError}
							<p class="text-destructive text-sm">{readError}</p>
						{:else if selected.contentType.includes('markdown') || selected.path.endsWith('.md')}
							<MarkdownContent source={body} finalized />
						{:else}
							<pre class="whitespace-pre-wrap text-sm">{body}</pre>
						{/if}
					</div>
				{:else}
					<div class="flex min-h-[24rem] items-center justify-center p-6 text-sm text-muted-foreground">
						Select a file to preview it.
					</div>
				{/if}
			</div>
		</div>
	</StatePanel>
</div>
