<script lang="ts">
	/**
	 * Backlog E8.4 part 2: notes as a table of their properties, for a saved
	 * view or an ad-hoc scope (a folder and/or a tag). Spec 2026-11-16, D6/D7.
	 * Edits go one cell at a time through `PATCH /v1/vault/properties` with
	 * If-Match; a 412 reloads that row and says so. Nothing shows while the
	 * server's properties flag is off (the property-types route answers 404).
	 */
	import { resolve } from '$app/paths';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { ArrowLeft, Plus, RefreshCw, Save, Trash2, X } from '@lucide/svelte';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import PropertyTable from '#lib/components/vault/PropertyTable.svelte';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import type { VaultListResponse } from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { NoteConflictError } from '#lib/vault/editor.js';
	import {
		loadPropertyTypes,
		patchProperties,
		PropertyRefusedError,
		type PropertyType,
		type PropertyValue
	} from '#lib/vault/properties.js';
	import {
		cycleSort,
		deleteView,
		emptyState,
		hasScope,
		hiddenColumns,
		hideColumn,
		listViews,
		moveColumn,
		OP_LABELS,
		opNeedsValue,
		opsFor,
		queryRequest,
		runQuery,
		saveView,
		scopeLabel,
		setPropertyType,
		showColumn,
		stateFromView,
		viewInput,
		visibleColumns,
		type FilterOp,
		type PresentColumn,
		type QueryGroup,
		type QueryRow,
		type SavedView,
		type TableState
	} from '#lib/vault/table.js';

	/** Built-ins the server filters and sorts on (D6). */
	const BUILTINS: PresentColumn[] = [
		{ name: 'name', type: 'text', options: [] },
		{ name: 'path', type: 'text', options: [] },
		{ name: 'createdAt', type: 'datetime', options: [] },
		{ name: 'updatedAt', type: 'datetime', options: [] }
	];

	/** null until known; false while the server's flag is off. */
	let enabled = $state<boolean | null>(null);
	let views = $state<SavedView[]>([]);
	let selectedId = $state<string | null>(page.url.searchParams.get('view'));
	let table = $state<TableState>(
		emptyState({
			folder: page.url.searchParams.get('folder') ?? undefined,
			tag: page.url.searchParams.get('tag') ?? undefined
		})
	);
	let folderInput = $state(page.url.searchParams.get('folder') ?? '');
	let tagInput = $state(page.url.searchParams.get('tag') ?? '');

	let rows = $state<QueryRow[]>([]);
	let present = $state<PresentColumn[]>([]);
	let groups = $state<QueryGroup[] | undefined>(undefined);
	let nextCursor = $state<string | undefined>(undefined);
	let loading = $state(false);
	let loadingMore = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<{ text: string; tone: 'info' | 'error' } | null>(null);
	const saving = new SvelteSet<string>();

	let viewName = $state('');
	let savingView = $state(false);
	let confirmingDelete = $state(false);

	const selected = $derived(views.find((v) => v.id === selectedId) ?? null);
	const columns = $derived(visibleColumns(present, table.columns));
	const hidden = $derived(hiddenColumns(present, table.columns));
	const filterable = $derived([
		...present,
		...BUILTINS.filter((b) => !present.some((p) => p.name === b.name))
	]);
	const dirty = $derived(
		selected !== null &&
			JSON.stringify(viewInput(selected.name, table)) !==
				JSON.stringify(viewInput(selected.name, stateFromView(selected)))
	);

	function message(err: unknown, fallback: string): string {
		if (err instanceof PropertyRefusedError) return err.message;
		if (isAPIError(err)) return apiErrorMessage(err);
		return err instanceof Error ? err.message : fallback;
	}

	function typeOfFilter(name: string): PropertyType {
		return filterable.find((c) => c.name === name)?.type ?? 'text';
	}

	function setUrl() {
		const pairs: [string, string | undefined][] = selectedId
			? [['view', selectedId]]
			: [
					['folder', table.scope.folder],
					['tag', table.scope.tag]
				];
		const query = pairs
			.filter((p): p is [string, string] => Boolean(p[1]))
			.map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
			.join('&');
		replaceState(resolve(query ? `vault/table?${query}` : 'vault/table'), {});
	}

	async function run() {
		if (!hasScope(table.scope)) {
			rows = [];
			present = [];
			return;
		}
		loading = true;
		error = null;
		try {
			const out = await runQuery(session.api, queryRequest(table));
			rows = out.rows ?? [];
			present = out.columns ?? [];
			groups = out.groups;
			nextCursor = out.nextCursor;
		} catch (err) {
			error = message(err, 'Could not load the table.');
		} finally {
			loading = false;
		}
	}

	async function loadMore() {
		if (!nextCursor) return;
		loadingMore = true;
		try {
			const out = await runQuery(session.api, queryRequest(table, nextCursor));
			const seen = new Set(rows.map((r) => r.file.id));
			rows = [...rows, ...(out.rows ?? []).filter((r) => !seen.has(r.file.id))];
			nextCursor = out.nextCursor;
		} catch (err) {
			notice = { text: message(err, 'Could not load more.'), tone: 'error' };
		} finally {
			loadingMore = false;
		}
	}

	function applyScope(event: SubmitEvent) {
		event.preventDefault();
		selectedId = null;
		viewName = '';
		table = emptyState({ folder: folderInput, tag: tagInput });
		setUrl();
		void run();
	}

	function openView(view: SavedView) {
		selectedId = view.id;
		viewName = view.name;
		confirmingDelete = false;
		table = stateFromView(view);
		folderInput = view.scope.folder ?? '';
		tagInput = view.scope.tag ?? '';
		notice = null;
		setUrl();
		void run();
	}

	async function persistView(asNew: boolean) {
		const name = viewName.trim();
		if (!name) {
			notice = { text: 'Name the view first.', tone: 'error' };
			return;
		}
		savingView = true;
		try {
			const saved = await saveView(
				session.api,
				viewInput(name, table),
				asNew ? undefined : (selectedId ?? undefined)
			);
			views = [...views.filter((v) => v.id !== saved.id), saved].sort((a, b) =>
				a.name.localeCompare(b.name)
			);
			selectedId = saved.id;
			table = stateFromView(saved);
			setUrl();
			notice = { text: `Saved “${saved.name}”.`, tone: 'info' };
		} catch (err) {
			notice = { text: message(err, 'Could not save the view.'), tone: 'error' };
		} finally {
			savingView = false;
		}
	}

	async function removeView() {
		if (!selected) return;
		if (!confirmingDelete) {
			confirmingDelete = true;
			return;
		}
		const gone = selected;
		try {
			await deleteView(session.api, gone.id);
			views = views.filter((v) => v.id !== gone.id);
			selectedId = null;
			viewName = '';
			confirmingDelete = false;
			setUrl();
			notice = { text: `Deleted “${gone.name}”. Its notes are untouched.`, tone: 'info' };
		} catch (err) {
			notice = { text: message(err, 'Could not delete the view.'), tone: 'error' };
		}
	}

	function replaceRow(path: string, next: QueryRow | null) {
		rows = rows.map((r) => (r.file.path === path && next ? next : r));
	}

	/** The note changed elsewhere: read its row again from the listing. */
	async function reloadRow(path: string) {
		try {
			const found = await session.api.request<VaultListResponse>(
				parityEndpoints.vault.files({ q: path, limit: 50 }),
				{ responseKeys: 'asIs' }
			);
			const file = found.files.find((f) => f.path === path);
			if (file) replaceRow(path, { file, properties: file.properties ?? {} });
		} catch {
			// The notice already says to try again.
		}
	}

	async function editCell(row: QueryRow, name: string, value: PropertyValue) {
		const path = row.file.path;
		saving.add(path);
		notice = null;
		try {
			const file = await patchProperties(
				session.api,
				path,
				{ set: { [name]: value } },
				row.file.sha256 ?? null
			);
			replaceRow(path, { file, properties: file.properties ?? {} });
		} catch (err) {
			if (err instanceof NoteConflictError) {
				notice = {
					text: `“${path}” changed somewhere else. Its row has been reloaded; try again.`,
					tone: 'error'
				};
				await reloadRow(path);
			} else {
				notice = { text: message(err, 'Could not save that value.'), tone: 'error' };
			}
		} finally {
			saving.delete(path);
		}
	}

	async function changeType(name: string, type: PropertyType) {
		const options =
			type === 'select' || type === 'multiselect'
				? [
						...new Set(
							rows.flatMap((r) => {
								const v = r.properties[name];
								const items = Array.isArray(v) ? v : [v];
								return items.filter((x): x is string => typeof x === 'string' && x !== '');
							})
						)
					].sort()
				: [];
		try {
			await setPropertyType(session.api, name, type, options);
			notice = { text: `“${name}” is now a ${type} property.`, tone: 'info' };
			await run();
		} catch (err) {
			notice = { text: message(err, 'Could not change the type.'), tone: 'error' };
		}
	}

	function addFilter() {
		const first = filterable[0]?.name ?? 'name';
		table.filter = [...table.filter, { property: first, op: 'eq', value: '' }];
	}

	function setFilterProperty(index: number, property: string) {
		const ops = opsFor(typeOfFilter(property));
		const f = table.filter[index];
		table.filter[index] = { property, op: ops.includes(f.op) ? f.op : 'eq', value: f.value };
	}

	function filterValue(raw: string, property: string): unknown {
		const type = typeOfFilter(property);
		if (type === 'number' && raw.trim() !== '' && Number.isFinite(Number(raw))) return Number(raw);
		if (type === 'checkbox') return raw === 'true';
		return raw;
	}

	$effect(() => {
		void untrack(async () => {
			try {
				enabled = (await loadPropertyTypes(session.api)) !== null;
			} catch {
				enabled = true;
			}
			if (!enabled) return;
			try {
				views = (await listViews(session.api)).sort((a, b) => a.name.localeCompare(b.name));
			} catch (err) {
				notice = { text: message(err, 'Could not load your views.'), tone: 'error' };
			}
			const fromUrl = views.find((v) => v.id === selectedId);
			if (fromUrl) openView(fromUrl);
			else {
				selectedId = null;
				void run();
			}
		});
	});
</script>

<div class="mx-auto flex w-full max-w-7xl flex-col gap-5">
	<PageHeader
		title={selected?.name ?? 'Table'}
		description="Notes in a folder or with a tag, one row each, one column per property. Click a cell to edit it."
	>
		<Button variant="ghost" size="sm" class="gap-1" href={resolve('vault')}>
			<ArrowLeft class="size-3.5" />
			Vault
		</Button>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void run()}
			disabled={loading || !hasScope(table.scope)}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	{#if enabled === false}
		<StatePanel
			empty
			emptyTitle="Properties are off"
			emptyDescription="Tables need note properties, which aren’t turned on for this vault yet."
		/>
	{:else if enabled}
		<div class="grid gap-5 lg:grid-cols-[14rem_1fr]">
			<nav class="flex flex-col gap-1 text-sm" aria-label="Saved views">
				<p class="text-muted-foreground px-2 text-xs font-medium">Views</p>
				{#each views as view (view.id)}
					<button
						type="button"
						class="hover:bg-muted/50 truncate rounded px-2 py-1 text-left {view.id === selectedId
							? 'bg-muted font-medium'
							: ''}"
						aria-current={view.id === selectedId ? 'page' : undefined}
						onclick={() => openView(view)}
						title={scopeLabel(view.scope)}>{view.name}</button
					>
				{:else}
					<p class="text-muted-foreground px-2 text-xs">
						No saved views yet. Pick a folder or tag, then save it.
					</p>
				{/each}
			</nav>

			<div class="flex min-w-0 flex-col gap-3">
				<form class="flex flex-wrap items-end gap-2" onsubmit={applyScope} aria-label="Scope">
					<label class="text-muted-foreground flex flex-col gap-1 text-xs">
						Folder
						<Input class="h-8 w-48" placeholder="projects" bind:value={folderInput} />
					</label>
					<label class="text-muted-foreground flex flex-col gap-1 text-xs">
						Tag
						<Input class="h-8 w-36" placeholder="work" bind:value={tagInput} />
					</label>
					<Button type="submit" size="sm" variant="outline">Show</Button>
				</form>

				{#if hasScope(table.scope)}
					<div class="flex flex-col gap-2" aria-label="Filters">
						{#each table.filter as filter, index (index)}
							{@const type = typeOfFilter(filter.property)}
							<div class="flex flex-wrap items-center gap-2 text-sm">
								<select
									class="border-input bg-background h-8 rounded-md border px-2"
									aria-label="Filter {index + 1} property"
									value={filter.property}
									onchange={(e) => setFilterProperty(index, e.currentTarget.value)}
								>
									{#each filterable as column (column.name)}
										<option value={column.name}>{column.name}</option>
									{/each}
								</select>
								<select
									class="border-input bg-background h-8 rounded-md border px-2"
									aria-label="Filter {index + 1} condition"
									value={filter.op}
									onchange={(e) => {
										const op = opsFor(type).find((o) => o === e.currentTarget.value);
										if (op) table.filter[index].op = op satisfies FilterOp;
									}}
								>
									{#each opsFor(type) as op (op)}
										<option value={op}>{OP_LABELS[op]}</option>
									{/each}
								</select>
								{#if opNeedsValue(filter.op)}
									{#if type === 'checkbox'}
										<select
											class="border-input bg-background h-8 rounded-md border px-2"
											aria-label="Filter {index + 1} value"
											value={String(filter.value === true)}
											onchange={(e) =>
												(table.filter[index].value = e.currentTarget.value === 'true')}
										>
											<option value="true">Yes</option>
											<option value="false">No</option>
										</select>
									{:else}
										<Input
											class="h-8 w-48"
											aria-label="Filter {index + 1} value"
											type={type === 'number'
												? 'number'
												: type === 'date' || type === 'datetime'
													? 'date'
													: 'text'}
											value={typeof filter.value === 'string' || typeof filter.value === 'number'
												? String(filter.value)
												: ''}
											oninput={(e: Event & { currentTarget: HTMLInputElement }) =>
												(table.filter[index].value = filterValue(
													e.currentTarget.value,
													filter.property
												))}
										/>
									{/if}
								{/if}
								<button
									type="button"
									class="text-muted-foreground hover:text-destructive rounded p-1"
									aria-label="Remove filter {index + 1}"
									onclick={() => (table.filter = table.filter.filter((_, i) => i !== index))}
								>
									<X class="size-3.5" />
								</button>
							</div>
						{/each}
						<div class="flex flex-wrap items-center gap-2">
							<Button variant="ghost" size="sm" class="h-7 gap-1 px-2" onclick={addFilter}>
								<Plus class="size-3.5" />
								Add filter
							</Button>
							{#if table.filter.length}
								<Button size="sm" variant="outline" class="h-7" onclick={() => void run()}
									>Apply filters</Button
								>
							{/if}
							{#if hidden.length}
								<span class="text-muted-foreground ml-2 text-xs">Hidden:</span>
								{#each hidden as name (name)}
									<button
										type="button"
										class="bg-muted hover:bg-muted/70 rounded px-1.5 py-0.5 text-xs"
										aria-label="Show {name}"
										onclick={() => (table.columns = showColumn(table.columns, name))}>{name}</button
									>
								{/each}
							{/if}
						</div>
					</div>

					<form
						class="flex flex-wrap items-center gap-2"
						aria-label="Save view"
						onsubmit={(e) => {
							e.preventDefault();
							void persistView(selected === null);
						}}
					>
						<Input
							class="h-8 w-56"
							aria-label="View name"
							placeholder="Name this view"
							bind:value={viewName}
						/>
						{#if selected}
							<Button type="submit" size="sm" class="gap-1" disabled={savingView}>
								<Save class="size-3.5" />
								{dirty || viewName.trim() !== selected.name ? 'Update view' : 'Saved'}
							</Button>
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={savingView}
								onclick={() => void persistView(true)}>Save as new</Button
							>
							<Button
								type="button"
								size="sm"
								variant="ghost"
								class="text-destructive gap-1"
								onclick={() => void removeView()}
							>
								<Trash2 class="size-3.5" />
								{confirmingDelete ? 'Delete for good?' : 'Delete view'}
							</Button>
						{:else}
							<Button type="submit" size="sm" class="gap-1" disabled={savingView}>
								<Save class="size-3.5" />
								Save view
							</Button>
						{/if}
					</form>
				{/if}

				{#if notice}
					<p
						class="text-sm {notice.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'}"
						role={notice.tone === 'error' ? 'alert' : 'status'}
					>
						{notice.text}
					</p>
				{/if}

				{#if !hasScope(table.scope)}
					<StatePanel
						empty
						emptyTitle="Pick what to show"
						emptyDescription="Enter a folder or a tag, or open a saved view."
					/>
				{:else}
					<StatePanel
						{loading}
						{error}
						empty={rows.length === 0}
						emptyTitle="No notes here"
						emptyDescription="No Markdown note matches {scopeLabel(table.scope)} and these filters."
						onRetry={() => void run()}
					>
						<PropertyTable
							{columns}
							{rows}
							sort={table.sort}
							group={table.group}
							{groups}
							{saving}
							onSort={(name) => {
								table.sort = cycleSort(table.sort, name);
								void run();
							}}
							onGroup={(name) => {
								table.group = name;
								void run();
							}}
							onHide={(name) => (table.columns = hideColumn(present, table.columns, name))}
							onMove={(name, by) => (table.columns = moveColumn(present, table.columns, name, by))}
							onChangeType={(name, type) => void changeType(name, type)}
							onEdit={editCell}
							onInvalid={(text) => (notice = { text, tone: 'error' })}
						/>
						{#if nextCursor}
							<div class="mt-3 flex justify-center">
								<Button
									variant="outline"
									size="sm"
									disabled={loadingMore}
									onclick={() => void loadMore()}>Load more</Button
								>
							</div>
						{/if}
					</StatePanel>
				{/if}
			</div>
		</div>
	{/if}
</div>
