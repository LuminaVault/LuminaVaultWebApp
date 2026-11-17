<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import MetricTile from '#lib/components/parity/MetricTile.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import SectionPanel from '#lib/components/parity/SectionPanel.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { toast } from 'svelte-sonner';
	import { formatDateTime } from '#lib/parity/format.js';
	import type {
		Memory,
		MemoryLineageResponse,
		MemoryListResponse,
		MemoryProvenanceResponse,
		MemorySearchResponse
	} from '#lib/parity/types.js';
	import {
		MEMORY_KINDS,
		describeContribution,
		kindLabel,
		type MemoryKind
	} from '#lib/memories/memory-provenance.js';
	import ReviewActions from '#lib/components/resurface/ReviewActions.svelte';
	import {
		describeSchedule,
		optimisticReview,
		reviewToast,
		type ReviewAction
	} from '#lib/resurface/resurface.js';
	import { session } from '#lib/stores/session.svelte.js';
	import type { components } from '#lib/types/generated/api.js';
	import { RefreshCw, Search } from '@lucide/svelte';

	type SpaceDTO = components['schemas']['SpaceDTO'];
	type RelatedMemory = components['schemas']['RelatedMemoryDTO'];
	type MemoryRelatedResponse = components['schemas']['MemoryRelatedResponse'];

	let memories = $state<Memory[]>([]);
	let selected = $state<Memory | null>(null);
	let lineage = $state<MemoryLineageResponse | null>(null);
	let provenance = $state<MemoryProvenanceResponse | null>(null);
	let kindFilter = $state<MemoryKind | undefined>();
	/** `?space=<slug>` from a Space page, or `inbox`. */
	let spaceFilter = $state<string | undefined>();
	let spaces = $state<SpaceDTO[]>([]);
	let moving = $state(false);

	/**
	 * What the selected memory sits close to in meaning. Empty is an answer
	 * (the server drops anything past its distance floor), not a failure.
	 */
	let related = $state<RelatedMemory[]>([]);
	let relatedLoading = $state(false);
	let relatedSection = $state<HTMLElement | null>(null);
	/**
	 * `?related=1` — arrived from a "Connects to N" toast — scrolls the list
	 * into view once, for the memory it was opened with, and never again.
	 */
	let scrollToRelatedFor: string | null = null;

	async function loadRelated(memory: Memory) {
		related = [];
		relatedLoading = true;
		try {
			const response = await session.api.request<MemoryRelatedResponse>(
				parityEndpoints.memories.related(memory.id, 5)
			);
			if (selected?.id !== memory.id) return;
			related = response.items ?? [];
		} catch {
			if (selected?.id === memory.id) related = [];
		} finally {
			if (selected?.id === memory.id) relatedLoading = false;
		}
		if (scrollToRelatedFor === memory.id) {
			scrollToRelatedFor = null;
			await tick();
			relatedSection?.scrollIntoView({ block: 'center' });
		}
	}

	/** Opens a related memory the way a deep link would: by `?memory=`. */
	async function openRelated(item: RelatedMemory) {
		const url = new URL(window.location.href);
		url.searchParams.set('memory', item.id);
		url.searchParams.delete('related');
		history.replaceState(history.state, '', url);
		let target = memories.find((memory) => memory.id === item.id);
		if (!target) {
			try {
				target = await session.api.request<Memory>(parityEndpoints.memories.detail(item.id));
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : 'Could not open that memory.');
				return;
			}
			memories = [target, ...memories];
		}
		await selectMemory(target);
	}

	function spaceName(id: string | null | undefined): string | null {
		return spaces.find((space) => space.id === id)?.name ?? null;
	}

	/**
	 * Moves the selected memory to a Space, or out of every Space. A memory
	 * that came from a note goes where its note goes, so the server moves the
	 * note too — said out loud, because the note leaves its folder.
	 */
	async function moveSelected(spaceID: string) {
		if (!selected || moving) return;
		moving = true;
		try {
			const updated = await session.api.request<Memory>(
				parityEndpoints.memories.detail(selected.id),
				{ method: 'PATCH', body: { spaceId: spaceID || null } }
			);
			applyLocally(updated);
			const where = spaceName(updated.spaceId) ?? 'Inbox';
			toast.success(
				lineage?.vaultFile?.path
					? `Moved to ${where}, with the note it came from.`
					: `Moved to ${where}.`
			);
			if (lineage?.vaultFile?.path) void selectMemory(updated);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not move that.');
		} finally {
			moving = false;
		}
	}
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
							: spaceFilter === 'inbox'
								? 'Unfiled memories'
								: spaceFilter
									? `Memories in ${spaces.find((space) => space.slug === spaceFilter)?.name ?? spaceFilter}`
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
					healthFilter,
					kind: kindFilter,
					space: spaceFilter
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

	/**
	 * Editing, moderating and deleting a single memory.
	 *
	 * `PATCH /v1/memory/{id}` takes content, tags and `reviewState`; the server
	 * only allows `pending → approved|rejected` and answers 422 otherwise, so
	 * the review buttons are shown only while the memory is pending rather than
	 * offered and then rejected.
	 *
	 * `DELETE` is documented as a hard delete that does not archive, which is
	 * why it is behind a second click rather than a single button.
	 */
	let editing = $state(false);
	let draftContent = $state('');
	let draftTags = $state('');
	let draftKind = $state<MemoryKind | ''>('');
	let saving = $state(false);
	let confirmingDelete = $state(false);
	let deleting = $state(false);

	function startEditing() {
		if (!selected) return;
		draftContent = selected.content;
		draftTags = (selected.tags ?? []).join(', ');
		draftKind = selected.kind ?? '';
		editing = true;
	}

	function parseTags(value: string): string[] {
		return value
			.split(',')
			.map((tag) => tag.trim())
			.filter((tag) => tag.length > 0);
	}

	/** Keep the row in the list in step with the detail pane. */
	function applyLocally(updated: Memory) {
		selected = updated;
		memories = memories.map((memory) => (memory.id === updated.id ? updated : memory));
	}

	async function saveEdits() {
		if (!selected || saving) return;
		const trimmed = draftContent.trim();
		if (!trimmed) return;
		saving = true;
		try {
			const updated = await session.api.request<Memory>(
				parityEndpoints.memories.detail(selected.id),
				{
					method: 'PATCH',
					// An empty kind is sent as nothing: the server has no "unclassify".
					body: { content: trimmed, tags: parseTags(draftTags), kind: draftKind || undefined }
				}
			);
			applyLocally(updated);
			editing = false;
			toast.success('Memory updated.');
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not save that.');
		} finally {
			saving = false;
		}
	}

	async function review(verdict: 'approved' | 'rejected') {
		if (!selected || saving) return;
		saving = true;
		try {
			const updated = await session.api.request<Memory>(
				parityEndpoints.memories.detail(selected.id),
				{ method: 'PATCH', body: { reviewState: verdict } }
			);
			applyLocally(updated);
			toast.success(verdict === 'approved' ? 'Kept.' : 'Rejected.');
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not record that.');
		} finally {
			saving = false;
		}
	}

	async function deleteSelected() {
		if (!selected || deleting) return;
		const id = selected.id;
		deleting = true;
		try {
			await session.api.request(parityEndpoints.memories.detail(id), { method: 'DELETE' });
			memories = memories.filter((memory) => memory.id !== id);
			confirmingDelete = false;
			editing = false;
			// Land on a neighbour rather than an empty pane.
			selected = memories[0] ?? null;
			if (selected) void selectMemory(selected);
			else lineage = null;
			toast.success('Memory deleted.');
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not delete that.');
		} finally {
			deleting = false;
		}
	}

	/**
	 * "See this again": the resurfacing schedule for the selected memory, as
	 * last chosen here. The DTO does not carry it, so a memory opened fresh
	 * shows no choice rather than a guess. Optimistic through the shared
	 * helper: the line changes at the click and goes back if the server says no.
	 */
	let resurfaceChoice = $state<ReviewAction | null>(null);
	let resurfaceLine = $state<string | null>(null);
	let resurfacing = $state(false);

	async function scheduleResurface(action: ReviewAction) {
		if (!selected || resurfacing) return;
		const memory = selected;
		const previous = { choice: resurfaceChoice, line: resurfaceLine };
		resurfacing = true;
		const response = await optimisticReview({
			api: session.api,
			memoryId: memory.id,
			action,
			apply: () => {
				resurfaceChoice = action;
				resurfaceLine = reviewToast(action);
			},
			rollback: () => {
				if (selected?.id !== memory.id) return;
				resurfaceChoice = previous.choice;
				resurfaceLine = previous.line;
			}
		});
		resurfacing = false;
		if (response && selected?.id === memory.id) resurfaceLine = describeSchedule(response);
	}

	async function selectMemory(memory: Memory) {
		if (selected?.id !== memory.id) {
			resurfaceChoice = null;
			resurfaceLine = null;
		}
		selected = memory;
		editing = false;
		confirmingDelete = false;
		lineage = null;
		provenance = null;
		lineageError = null;
		loadingLineage = true;
		void loadRelated(memory);
		// Provenance is the "who saved this" line; a failure there must not
		// hide the lineage, so it is fetched and failed separately.
		void session.api
			.request<MemoryProvenanceResponse>(parityEndpoints.memories.provenance(memory.id))
			.then((response) => {
				if (selected?.id === memory.id) provenance = response;
			})
			.catch(() => {});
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
		spaceFilter = params.get('space') || undefined;
		if (params.get('related') === '1') scrollToRelatedFor = params.get('memory');
		void session.api
			.request<{ spaces: SpaceDTO[] }>('/v1/spaces')
			.then((response) => (spaces = response.spaces))
			.catch(() => {});
		void loadPage();
	});
</script>

<div class="mx-auto flex max-w-7xl flex-col gap-6">
	<PageHeader
		title="Memories"
		description="Search everything Lumina remembers, and trace where each memory came from."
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
					{spaceFilter
						? 'Only memories filed here.'
						: 'Showing the queue recommended by Usage Intelligence.'}
				</p>
			</div>
			<Button
				variant="ghost"
				size="sm"
				onclick={() => {
					healthFilter = undefined;
					reviewState = undefined;
					spaceFilter = undefined;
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

	<div class="flex flex-wrap gap-2" role="group" aria-label="Filter by kind">
		{#each [{ id: undefined, plural: 'All' }, ...MEMORY_KINDS] as option (option.id ?? 'all')}
			<Button
				variant={kindFilter === option.id ? 'default' : 'outline'}
				size="sm"
				aria-pressed={kindFilter === option.id}
				onclick={() => {
					kindFilter = option.id;
					query = '';
					void loadPage(0);
				}}>{option.plural}</Button
			>
		{/each}
	</div>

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
							{#if kindLabel(memory.kind)}
								<Badge variant="secondary">{kindLabel(memory.kind)}</Badge>
							{/if}
							{#if spaceName(memory.spaceId)}
								<Badge variant="outline">{spaceName(memory.spaceId)}</Badge>
							{/if}
							<Badge variant="outline" class="capitalize">{memory.reviewState}</Badge>
							<span>{formatDateTime(memory.createdAt)}</span>
						</div>
					</button>
				{/each}
			</div>

			<div class="border-border/70 bg-card/40 rounded-lg border p-4">
				{#if selected}
					<div class="flex flex-col gap-4">
						<div class="flex items-start justify-between gap-3">
							<div>
								<h2 class="text-lg font-semibold">Memory detail</h2>
								<p class="text-muted-foreground mt-1 text-xs">{selected.id}</p>
							</div>
							{#if !editing}
								<div class="flex shrink-0 gap-1">
									<Button
										variant="ghost"
										size="sm"
										href={resolve(`brain?focus=${encodeURIComponent(selected.id.toUpperCase())}`)}
										>Show in graph</Button
									>
									<Button variant="outline" size="sm" onclick={startEditing}>Edit</Button>
									<Button
										variant="ghost"
										size="sm"
										class="text-destructive"
										onclick={() => (confirmingDelete = true)}
									>
										Delete
									</Button>
								</div>
							{/if}
						</div>

						{#if confirmingDelete}
							<!--
								Two steps on purpose: the endpoint is documented as a hard
								delete that does not archive, so there is nothing to undo.
							-->
							<div class="border-destructive/40 bg-destructive/10 rounded-lg border p-3">
								<p class="text-sm font-medium">Delete this memory permanently?</p>
								<p class="text-muted-foreground mt-1 text-sm">
									It is not archived, and it cannot be recovered.
								</p>
								<div class="mt-3 flex gap-2">
									<Button
										variant="destructive"
										size="sm"
										disabled={deleting}
										onclick={() => void deleteSelected()}
									>
										{deleting ? 'Deleting…' : 'Delete permanently'}
									</Button>
									<Button variant="ghost" size="sm" onclick={() => (confirmingDelete = false)}>
										Cancel
									</Button>
								</div>
							</div>
						{/if}

						{#if editing}
							<div class="flex flex-col gap-3">
								<textarea
									bind:value={draftContent}
									rows="6"
									aria-label="Memory content"
									class="border-border/80 bg-card/40 focus-visible:ring-ring w-full resize-y rounded-lg border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
								></textarea>
								<Input
									bind:value={draftTags}
									aria-label="Tags"
									placeholder="comma, separated, tags"
								/>
								<select
									bind:value={draftKind}
									aria-label="Kind"
									class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
								>
									<option value="" disabled={!!selected.kind}>Unclassified</option>
									{#each MEMORY_KINDS as option (option.id)}
										<option value={option.id}>{option.label}</option>
									{/each}
								</select>
								<div class="flex gap-2">
									<Button
										size="sm"
										disabled={!draftContent.trim() || saving}
										onclick={() => void saveEdits()}
									>
										{saving ? 'Saving…' : 'Save'}
									</Button>
									<Button variant="ghost" size="sm" onclick={() => (editing = false)}>Cancel</Button
									>
								</div>
							</div>
						{:else}
							<p class="whitespace-pre-wrap text-sm leading-relaxed">{selected.content}</p>
							{#if (selected.tags ?? []).length > 0}
								<div class="flex flex-wrap gap-2">
									{#each selected.tags ?? [] as tag (tag)}
										<Badge variant="secondary">{tag}</Badge>
									{/each}
								</div>
							{/if}
						{/if}

						{#if selected.reviewState === 'pending'}
							<!--
								Only a pending memory can be approved or rejected — the server
								answers 422 for any other transition, so the choice is offered
								only when it is legal.
							-->
							<div class="border-border/70 flex flex-wrap items-center gap-2 rounded-lg border p-3">
								<p class="text-sm">Keep this memory?</p>
								<Button
									size="sm"
									class="ml-auto"
									disabled={saving}
									onclick={() => void review('approved')}
								>
									Keep
								</Button>
								<Button
									variant="outline"
									size="sm"
									disabled={saving}
									onclick={() => void review('rejected')}
								>
									Reject
								</Button>
							</div>
						{/if}

						{#if selected.reviewState !== 'pending' && selected.reviewState !== 'rejected'}
							<!--
								Resurfacing never returns a rejected memory or one still
								awaiting approval, so the schedule is offered only where it
								means something. "Keep" lives on Home and /today; here it
								would sit next to the moderation "Keep" above.
							-->
							<div class="flex flex-wrap items-center gap-2">
								<p class="text-muted-foreground text-sm">See this again</p>
								<ReviewActions
									label="See this again"
									actions={['soon', 'later', 'never']}
									chosen={resurfaceChoice}
									disabled={resurfacing}
									onreview={(action) => void scheduleResurface(action)}
								/>
								<p class="text-muted-foreground text-xs" role="status">{resurfaceLine ?? ''}</p>
							</div>
						{/if}

						{#if spaces.length > 0}
							<label class="flex items-center gap-2 text-sm">
								<span class="text-muted-foreground">Space</span>
								<select
									value={selected.spaceId ?? ''}
									disabled={moving}
									onchange={(event) =>
										void moveSelected((event.currentTarget as HTMLSelectElement).value)}
									class="border-input bg-background rounded-lg border px-3 py-1.5 text-sm"
								>
									<option value="">Inbox</option>
									{#each spaces as space (space.id)}
										<option value={space.id}>{space.name}</option>
									{/each}
								</select>
							</label>
						{/if}

						<section
							bind:this={relatedSection}
							class="flex flex-col gap-2"
							aria-labelledby="memory-related-heading"
						>
							<h3 id="memory-related-heading" class="text-sm font-semibold">Related</h3>
							{#if relatedLoading}
								<p class="text-muted-foreground text-sm">Finding what this connects to…</p>
							{:else if related.length === 0}
								<p class="text-muted-foreground text-sm">Nothing closely related yet.</p>
							{:else}
								<ul class="flex flex-col gap-1.5">
									{#each related as item (item.id)}
										<li>
											<button
												type="button"
												class="hover:bg-muted/40 border-border/60 flex w-full flex-col gap-1.5 rounded-lg border px-3 py-2 text-left"
												onclick={() => void openRelated(item)}
											>
												<span class="line-clamp-2 text-sm">{item.snippet}</span>
												<span
													class="text-muted-foreground flex flex-wrap items-center gap-2 text-xs"
												>
													{#if kindLabel(item.kind)}
														<Badge variant="secondary">{kindLabel(item.kind)}</Badge>
													{/if}
													<span>{formatDateTime(item.createdAt)}</span>
												</span>
											</button>
										</li>
									{/each}
								</ul>
							{/if}
						</section>

						<SectionPanel title="Source">
							{#if provenance && provenance.contributions.length > 0}
								<ul class="grid gap-2 text-sm">
									{#each provenance.contributions as contribution (contribution.id)}
										<li class="flex flex-wrap items-baseline justify-between gap-2">
											<span>{describeContribution(contribution)}</span>
											<span class="text-muted-foreground text-xs"
												>{formatDateTime(contribution.createdAt)}</span
											>
										</li>
									{/each}
								</ul>
							{:else}
								<p class="text-muted-foreground text-sm">
									Saved {formatDateTime(selected.createdAt)}
								</p>
							{/if}
							{#if lineage?.vaultFile?.path}
								<a
									class="text-primary mt-2 inline-block text-sm underline-offset-4 hover:underline"
									href={`/vault?path=${encodeURIComponent(lineage.vaultFile.path)}`}
									>Open the note it came from</a
								>
							{/if}
						</SectionPanel>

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
