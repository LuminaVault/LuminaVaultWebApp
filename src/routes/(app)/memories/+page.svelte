<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import SectionPanel from '$lib/components/parity/SectionPanel.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type {
		Memory,
		MemoryLineageResponse,
		MemoryListResponse,
		MemorySearchResponse
	} from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { RefreshCw, Search } from '@lucide/svelte';

	let memories = $state<Memory[]>([]);
	let selected = $state<Memory | null>(null);
	let lineage = $state<MemoryLineageResponse | null>(null);
	let query = $state('');
	let offset = $state(0);
	let loading = $state(true);
	let searching = $state(false);
	let loadingLineage = $state(false);
	let error = $state<string | null>(null);
	let lineageError = $state<string | null>(null);
	type HealthFilter = 'review-overdue' | 'pending' | 'unorganized' | 'unused';
	const allowedHealthFilters = new Set<HealthFilter>([
		'review-overdue',
		'pending',
		'unorganized',
		'unused'
	]);
	let healthFilter = $state<HealthFilter | undefined>();
	let reviewState = $state<string | undefined>();
	const activeQueueLabel = $derived(
		healthFilter === 'review-overdue'
			? 'Review overdue'
			: healthFilter === 'pending'
				? 'Pending review'
				: healthFilter === 'unorganized'
					? 'Unorganized memories'
					: healthFilter === 'unused'
						? 'Unused knowledge'
						: reviewState === 'pending'
							? 'Pending review'
							: null
	);

	const pendingCount = $derived(
		memories.filter((memory) => memory.reviewState === 'pending').length
	);
	const tagCount = $derived(new Set(memories.flatMap((memory) => memory.tags ?? [])).size);

	async function loadPage(nextOffset = 0) {
		loading = true;
		error = null;
		try {
			const response = await session.api.request<MemoryListResponse>(
				parityEndpoints.memories.list({
					limit: 50,
					offset: nextOffset,
					reviewState,
					healthFilter
				})
			);
			memories = response.memories ?? [];
			offset = response.offset ?? nextOffset;
			const targetID = new URLSearchParams(window.location.search).get('memory');
			if (targetID) {
				let target = memories.find((memory) => memory.id === targetID);
				if (!target) {
					target = await session.api.request<Memory>(`/v1/memory/${encodeURIComponent(targetID)}`);
					memories = [target, ...memories];
				}
				await selectMemory(target);
			} else if (!selected && memories.length > 0) {
				void selectMemory(memories[0]);
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load memories.';
		} finally {
			loading = false;
		}
	}

	async function searchMemories() {
		if (!query.trim()) {
			await loadPage(0);
			return;
		}
		searching = true;
		error = null;
		try {
			const response = await session.api.request<MemorySearchResponse>(
				parityEndpoints.memories.search(),
				{
					method: 'POST',
					body: { query: query.trim(), limit: 50 }
				}
			);
			memories = (response.results ?? []).map((result) => result.memory);
			selected = memories[0] ?? null;
			if (selected) void selectMemory(selected);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not search memories.';
		} finally {
			searching = false;
		}
	}

	async function selectMemory(memory: Memory) {
		selected = memory;
		lineage = null;
		lineageError = null;
		loadingLineage = true;
		try {
			lineage = await session.api.request<MemoryLineageResponse>(
				parityEndpoints.memories.lineage(memory.id)
			);
		} catch (err) {
			lineageError = err instanceof Error ? err.message : 'Could not load lineage.';
		} finally {
			loadingLineage = false;
		}
	}

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const requestedFilter = params.get('filter');
		healthFilter = allowedHealthFilters.has(requestedFilter as HealthFilter)
			? (requestedFilter as HealthFilter)
			: undefined;
		reviewState = params.get('reviewState') || undefined;
		void loadPage();
	});
</script>

<div class="mx-auto flex max-w-7xl flex-col gap-6">
	<PageHeader
		title="Memories"
		description="Browse and search the same persisted memory layer used by iOS settings, Brain, and memory-grounded chat."
		endpoints={['GET /v1/memory', 'POST /v1/memory/search', 'GET /v1/memory/{id}/lineage']}
	>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void loadPage(offset)}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	{#if activeQueueLabel}
		<div
			class="border-primary/30 bg-primary/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3"
		>
			<div>
				<p class="text-sm font-medium">{activeQueueLabel}</p>
				<p class="text-muted-foreground text-xs">
					Showing the queue recommended by Usage Intelligence.
				</p>
			</div>
			<Button
				variant="ghost"
				size="sm"
				onclick={() => {
					healthFilter = undefined;
					reviewState = undefined;
					history.replaceState(null, '', '/memories');
					void loadPage(0);
				}}>Show all</Button
			>
		</div>
	{/if}

	<div class="grid gap-3 sm:grid-cols-3">
		<MetricTile label="Loaded memories" value={memories.length} />
		<MetricTile label="Pending review" value={pendingCount} />
		<MetricTile label="Visible tags" value={tagCount} />
	</div>

	<form
		class="flex max-w-2xl gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void searchMemories();
		}}
	>
		<Input placeholder="Semantic search" bind:value={query} />
		<Button type="submit" class="gap-1" disabled={searching}>
			<Search class="size-3.5" />
			{searching ? 'Searching…' : 'Search'}
		</Button>
		<Button
			variant="outline"
			onclick={() => {
				query = '';
				void loadPage(0);
			}}>Clear</Button
		>
	</form>

	<StatePanel
		{loading}
		{error}
		empty={memories.length === 0}
		emptyTitle="No memories found"
		onRetry={() => void loadPage(offset)}
	>
		<div class="grid min-h-[34rem] gap-4 lg:grid-cols-[minmax(18rem,28rem)_1fr]">
			<div class="border-border/70 bg-card/30 max-h-[40rem] overflow-auto rounded-lg border">
				{#each memories as memory (memory.id)}
					<button
						type="button"
						class="hover:bg-muted/40 flex w-full flex-col gap-2 border-b border-border/40 px-3 py-3 text-left {selected?.id ===
						memory.id
							? 'bg-primary/10 text-primary'
							: ''}"
						onclick={() => void selectMemory(memory)}
					>
						<p class="line-clamp-3 text-sm">{memory.content}</p>
						<div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
							<Badge variant="outline" class="capitalize">{memory.reviewState}</Badge>
							<span>{formatDateTime(memory.createdAt)}</span>
						</div>
					</button>
				{/each}
			</div>

			<div class="border-border/70 bg-card/40 rounded-lg border p-4">
				{#if selected}
					<div class="flex flex-col gap-4">
						<div>
							<h2 class="text-lg font-semibold">Memory detail</h2>
							<p class="text-muted-foreground mt-1 text-xs">{selected.id}</p>
						</div>
						<p class="whitespace-pre-wrap text-sm leading-relaxed">{selected.content}</p>
						{#if (selected.tags ?? []).length > 0}
							<div class="flex flex-wrap gap-2">
								{#each selected.tags ?? [] as tag (tag)}
									<Badge variant="secondary">{tag}</Badge>
								{/each}
							</div>
						{/if}

						<SectionPanel title="Lineage">
							{#if loadingLineage}
								<p class="text-muted-foreground text-sm">Loading lineage…</p>
							{:else if lineageError}
								<p class="text-destructive text-sm">{lineageError}</p>
							{:else if lineage}
								<div class="grid gap-3 text-sm">
									<div class="rounded-lg border border-border/70 p-3">
										<p class="text-muted-foreground text-xs">Source file</p>
										<p class="mt-1 font-mono">
											{lineage.vaultFile?.path ?? 'No linked vault file'}
										</p>
									</div>
									<div class="rounded-lg border border-border/70 p-3">
										<p class="text-muted-foreground text-xs">Ancestors</p>
										<p class="mt-1">{lineage.ancestors?.length ?? 0}</p>
									</div>
								</div>
							{/if}
						</SectionPanel>
					</div>
				{:else}
					<p class="text-muted-foreground text-sm">Select a memory to inspect it.</p>
				{/if}
			</div>
		</div>
	</StatePanel>
</div>
