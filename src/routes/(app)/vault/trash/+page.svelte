<script lang="ts">
	import { resolve } from '$app/paths';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { formatBytes, formatDateTime, truncateMiddle } from '#lib/parity/format.js';
	import type { VaultFile, VaultTrashItem, VaultTrashList } from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { daysLeftLabel, restoredMessage, TRASH_RETENTION_DAYS } from '#lib/vault/trash.js';
	import { ArrowLeft, RefreshCw, RotateCcw, Trash2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import { SvelteSet } from 'svelte/reactivity';

	// Backlog E3.3. A delete on any client moves the file here; the server
	// removes it for good after TRASH_RETENTION_DAYS.
	let items = $state<VaultTrashItem[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	/** The row whose "Delete forever" is waiting for a second click. */
	let confirming = $state<string | null>(null);
	/** Rows with a request in flight, so a double click can't send two. */
	const busy = new SvelteSet<string>();

	async function load() {
		loading = true;
		error = null;
		try {
			const list = await session.api.request<VaultTrashList>(parityEndpoints.vault.trash());
			items = list.items;
		} catch (err) {
			error = message(err, 'Could not load the trash.');
		} finally {
			loading = false;
		}
	}

	function setBusy(id: string, on: boolean) {
		if (on) busy.add(id);
		else busy.delete(id);
	}

	function message(err: unknown, fallback: string): string {
		if (isAPIError(err)) return apiErrorMessage(err);
		return err instanceof Error ? err.message : fallback;
	}

	function drop(id: string) {
		items = items.filter((item) => item.id !== id);
	}

	async function restore(item: VaultTrashItem) {
		setBusy(item.id, true);
		try {
			const file = await session.api.request<VaultFile>(
				parityEndpoints.vault.trashRestore(item.id),
				{ method: 'POST' }
			);
			drop(item.id);
			toast.success(restoredMessage(item, file.path));
		} catch (err) {
			if (isAPIError(err) && err.kind === 'httpError' && err.statusCode === 410) {
				drop(item.id);
				toast.error('This file is no longer available.');
			} else {
				toast.error(message(err, 'Could not restore the file.'));
			}
		} finally {
			setBusy(item.id, false);
		}
	}

	async function deleteForever(item: VaultTrashItem) {
		if (confirming !== item.id) {
			confirming = item.id;
			return;
		}
		confirming = null;
		setBusy(item.id, true);
		try {
			await session.api.request<void>(parityEndpoints.vault.trashItem(item.id), {
				method: 'DELETE'
			});
			drop(item.id);
			toast.success(`Deleted ${item.path} for good`);
		} catch (err) {
			toast.error(message(err, 'Could not delete the file.'));
		} finally {
			setBusy(item.id, false);
		}
	}

	$effect(() => {
		void load();
	});
</script>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-6">
	<PageHeader
		title="Trash"
		description="Deleted files stay here for {TRASH_RETENTION_DAYS} days. Restore one to put it back where it was."
	>
		<Button variant="ghost" size="sm" class="gap-1" href={resolve('vault')}>
			<ArrowLeft class="size-3.5" />
			Vault
		</Button>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<StatePanel
		{loading}
		{error}
		empty={items.length === 0}
		emptyTitle="Trash is empty"
		emptyDescription="Files you delete show up here for {TRASH_RETENTION_DAYS} days."
		onRetry={() => void load()}
	>
		<ul
			class="border-border/70 bg-card/30 divide-border/50 divide-y rounded-lg border"
			data-testid="trash-list"
		>
			{#each items as item (item.id)}
				<li class="flex flex-wrap items-center gap-3 px-4 py-3" aria-label={item.path}>
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-medium" title={item.path}>
							{item.title ?? truncateMiddle(item.path, 64)}
						</p>
						<p class="text-muted-foreground text-xs">
							{#if item.title}{truncateMiddle(item.path, 48)} ·
							{/if}{formatBytes(item.sizeBytes)} · deleted {formatDateTime(item.deletedAt)} · {daysLeftLabel(
								item.deletedAt
							)}
						</p>
					</div>
					<div class="flex shrink-0 gap-2">
						<Button
							variant="outline"
							size="sm"
							class="gap-1"
							disabled={busy.has(item.id)}
							onclick={() => void restore(item)}
						>
							<RotateCcw class="size-3.5" />
							Restore
						</Button>
						{#if confirming === item.id}
							<Button
								variant="destructive"
								size="sm"
								disabled={busy.has(item.id)}
								onclick={() => void deleteForever(item)}
							>
								Confirm delete
							</Button>
							<Button variant="ghost" size="sm" onclick={() => (confirming = null)}>Cancel</Button>
						{:else}
							<Button
								variant="ghost"
								size="sm"
								class="text-destructive gap-1"
								disabled={busy.has(item.id)}
								onclick={() => void deleteForever(item)}
							>
								<Trash2 class="size-3.5" />
								Delete forever
							</Button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</StatePanel>
</div>
