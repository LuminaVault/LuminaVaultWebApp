<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import type { ImportApproveResponse, ImportCreateResponse, ImportStatusResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { toast } from 'svelte-sonner';

	let urlsText = $state('');
	let sessionId = $state('');
	let status = $state<ImportStatusResponse | null>(null);
	let approved = $state<ImportApproveResponse | null>(null);
	let working = $state(false);
	let error = $state<string | null>(null);

	const urls = $derived(
		urlsText
			.split(/\s+/)
			.map((url) => url.trim())
			.filter((url) => url.length > 0)
	);

	async function startImport() {
		working = true;
		error = null;
		approved = null;
		try {
			const response = await session.api.request<ImportCreateResponse>(parityEndpoints.imports.create(), {
				method: 'POST',
				body: { sourceType: 'urls', urls }
			});
			sessionId = response.sessionId;
			toast.success('Import staged.');
			await pollStatus();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not start import.';
		} finally {
			working = false;
		}
	}

	async function pollStatus() {
		if (!sessionId.trim()) return;
		working = true;
		error = null;
		try {
			status = await session.api.request<ImportStatusResponse>(parityEndpoints.imports.status(sessionId.trim()));
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load import status.';
		} finally {
			working = false;
		}
	}

	async function categorize() {
		if (!sessionId.trim()) return;
		working = true;
		error = null;
		try {
			await session.api.request(parityEndpoints.imports.categorize(sessionId.trim()), { method: 'POST' });
			await pollStatus();
		} finally {
			working = false;
		}
	}

	async function approve() {
		if (!sessionId.trim()) return;
		working = true;
		error = null;
		try {
			approved = await session.api.request<ImportApproveResponse>(
				parityEndpoints.imports.approve(sessionId.trim()),
				{ method: 'POST', body: {} }
			);
			toast.success('Import approved.');
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not approve import.';
		} finally {
			working = false;
		}
	}
</script>

<div class="mx-auto flex max-w-5xl flex-col gap-6">
	<PageHeader
		title="Import"
		description="Stage URL batches into the vault/import pipeline, then categorize and approve them into Spaces and memory."
		endpoints={['POST /v1/import', 'GET /v1/import/{id}', 'POST /v1/import/{id}/categorize', 'POST /v1/import/{id}/approve']}
	/>

	<div class="grid gap-6 lg:grid-cols-[1fr_22rem]">
		<section class="flex flex-col gap-3">
			<label class="text-sm font-medium" for="urls">URLs</label>
			<textarea
				id="urls"
				class="border-input bg-background min-h-64 rounded-lg border p-3 font-mono text-sm"
				bind:value={urlsText}
				placeholder="https://example.com/article&#10;https://example.com/docs"
			></textarea>
			<div class="flex flex-wrap gap-2">
				<Button disabled={working || urls.length === 0} onclick={() => void startImport()}>
					{working ? 'Working…' : `Stage ${urls.length} URLs`}
				</Button>
				<Button variant="outline" disabled={working || !sessionId} onclick={() => void pollStatus()}>
					Refresh status
				</Button>
				<Button variant="outline" disabled={working || !sessionId} onclick={() => void categorize()}>
					Categorize
				</Button>
				<Button variant="outline" disabled={working || !sessionId} onclick={() => void approve()}>
					Approve
				</Button>
			</div>
			{#if sessionId}
				<p class="text-muted-foreground text-xs">Session: <span class="font-mono">{sessionId}</span></p>
			{/if}
		</section>

		<StatePanel loading={working && !status} {error} empty={false}>
			<div class="rounded-lg border border-border/70 bg-card/40 p-4">
				<h2 class="font-medium">Status</h2>
				{#if status}
					<dl class="mt-3 grid gap-2 text-sm">
						<div class="flex justify-between gap-4"><dt class="text-muted-foreground">State</dt><dd>{status.status}</dd></div>
						<div class="flex justify-between gap-4"><dt class="text-muted-foreground">Total</dt><dd>{status.total}</dd></div>
						<div class="flex justify-between gap-4"><dt class="text-muted-foreground">Staged</dt><dd>{status.staged}</dd></div>
						<div class="flex justify-between gap-4"><dt class="text-muted-foreground">Items</dt><dd>{status.items.length}</dd></div>
					</dl>
				{:else}
					<p class="text-muted-foreground mt-2 text-sm">No import session loaded.</p>
				{/if}
				{#if approved}
					<div class="mt-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
						<p>Filed {approved.filed} items.</p>
						<p class="text-muted-foreground">Memories ingested: {approved.memoriesIngested}</p>
					</div>
				{/if}
			</div>
		</StatePanel>
	</div>

	{#if status?.items.length}
		<div class="grid gap-2">
			{#each status.items as item (item.id)}
				<div class="rounded-lg border border-border/70 bg-card/40 p-3 text-sm">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div>
							<p class="font-medium">{item.title ?? item.url ?? item.id}</p>
							{#if item.url}
								<p class="text-muted-foreground">{item.url}</p>
							{/if}
						</div>
						<p class="text-muted-foreground">{item.status} · {item.proposedSpace ?? 'unfiled'}</p>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
