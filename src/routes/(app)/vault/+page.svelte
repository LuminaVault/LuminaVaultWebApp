<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import MetricTile from '#lib/components/parity/MetricTile.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import ExportVaultButton from '#lib/components/vault/ExportVaultButton.svelte';
	import NoteContent from '#lib/components/vault/NoteContent.svelte';
	import NoteLinksPanel from '#lib/components/vault/NoteLinksPanel.svelte';
	import NewFromTemplateDialog from '#lib/components/vault/NewFromTemplateDialog.svelte';
	import NoteEditorPanel from '#lib/components/vault/NoteEditorPanel.svelte';
	import NoteHistoryDrawer from '#lib/components/vault/NoteHistoryDrawer.svelte';
	import PropertiesPanel from '#lib/components/vault/PropertiesPanel.svelte';
	import VaultImage from '#lib/components/vault/VaultImage.svelte';
	import {
		loadPropertyTypes,
		stripFrontmatter,
		type PropertyTypes
	} from '#lib/vault/properties.js';
	import { shouldReduceMotion } from '#lib/motion.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { formatBytes, formatDateTime, truncateMiddle } from '#lib/parity/format.js';
	import type {
		VaultFile,
		VaultLinks,
		VaultListResponse,
		VaultTrashList
	} from '#lib/parity/types.js';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { newestForPath, restoredMessage } from '#lib/vault/trash.js';
	import { openDailyNote } from '#lib/vault/templates.js';
	import { canEditOnWeb, createNote } from '#lib/vault/editor.js';
	import { isImagePath } from '#lib/vault/image-paths.js';
	import { findByPath } from '#lib/vault/names.js';
	import { toast } from 'svelte-sonner';
	import { session } from '#lib/stores/session.svelte.js';
	import { createVaultFeed } from '#lib/vault/vault-feed.svelte.js';
	import { groupNoteLinks, type NoteLinkGroups } from '#lib/vault/note-links.js';
	import {
		CalendarDays,
		FilePlus2,
		History,
		Pencil,
		Plus,
		RefreshCw,
		Search,
		Trash2,
		Table2
	} from '@lucide/svelte';

	// The listing is shared with the capture home; this page owns only the
	// reader half. `limit: 100` keeps the previous page size.
	const feed = createVaultFeed({ api: session.api, limit: 100 });
	const files = $derived(feed.files);

	let selected = $state<VaultFile | null>(null);
	let body = $state('');
	let query = $state('');
	let reading = $state(false);
	let readError = $state<string | null>(null);
	let trashing = $state(false);
	let openingDaily = $state(false);
	/** Backlog E5.2: the reader is showing the editor for `selected`. */
	let editing = $state(false);
	let creatingNote = $state(false);
	let templateDialogOpen = $state(false);
	/** Backlog E4.4: the history drawer for `selected`. */
	let historyOpen = $state(false);
	/** Backlog E8.4: the vault's property types; null while properties are off. */
	let propertyTypes = $state<PropertyTypes | null>(null);
	$effect(() => {
		void untrack(() => loadPropertyTypes(session.api))
			.then((types) => (propertyTypes = types))
			.catch(() => (propertyTypes = null));
	});
	/**
	 * Rendered view: the frontmatter is never body text. With properties on it
	 * shows as the properties panel; with them off (VAULT_PROPERTIES_ENABLED
	 * unset) it is simply hidden, and Source still has every line. Invalid YAML
	 * stays visible so the reader can see what is wrong.
	 */
	const renderedBody = $derived(selected?.propertiesError ? body : stripFrontmatter(body));
	/**
	 * A note this page just created or opened by path (daily note, template).
	 * It stays open even when the current filter or page size hides it.
	 */
	let pinnedPath: string | null = null;

	let linkGroups = $state<NoteLinkGroups | null>(null);
	let linksLoading = $state(false);
	let linksError = $state<string | null>(null);
	/** Bumped per open, so a slow reply for the previous note can't land on this one. */
	let linksRequest = 0;

	/**
	 * Following a citation lands here. Rendered markdown has no line numbers, so
	 * a hit that says "lines 40-58" is only checkable against the source — the
	 * view flips automatically when a line is requested.
	 */
	/**
	 * `?space=<slug>` scopes the listing to one Space. Arriving here from a Space
	 * is the whole reason the Space page no longer tells people to go and use the
	 * iOS app. The server filters by slug; `inbox` is its reserved value for
	 * unfiled notes.
	 */
	const spaceFilter = $derived(page.url.searchParams.get('space'));

	let viewMode = $state<'rendered' | 'source'>('rendered');
	let focusLine = $state<number | null>(null);

	const sourceLines = $derived(body.length > 0 ? body.split('\n') : []);
	const isMarkdown = $derived(
		selected !== null &&
			(selected.contentType.includes('markdown') || selected.path.endsWith('.md'))
	);

	const isImage = $derived(selected !== null && isImagePath(selected.path));

	/** The totals count the files loaded so far; "+" says there are more. */
	const more = $derived(feed.hasMore ? '+' : '');

	const totalBytes = $derived(files.reduce((sum, file) => sum + (file.sizeBytes ?? 0), 0));
	const markdownFiles = $derived(
		files.filter((file) => file.contentType.includes('markdown') || file.path.endsWith('.md'))
			.length
	);

	/**
	 * `silent` skips the spinner: a background revalidation must not blank a
	 * listing you are reading, so the old rows stay put until the new ones
	 * arrive. The feed owns that behaviour; what stays here is the reader's
	 * reaction to a file that is no longer listed.
	 */
	async function loadFiles({
		silent = false,
		newest = false
	}: { silent?: boolean; newest?: boolean } = {}) {
		// A background reload keeps the filter: text still being typed is not one yet.
		if (!silent) {
			feed.space = spaceFilter;
			feed.query = query.trim() || null;
		}
		await feed.load({ silent, newest });
		if (
			selected &&
			selected.path !== pinnedPath &&
			!feed.files.some((file) => file.path === selected?.path)
		) {
			selected = null;
			body = '';
		}
	}

	async function loadLinks(file: VaultFile) {
		const request = ++linksRequest;
		linkGroups = null;
		linksError = null;
		linksLoading = true;
		try {
			const links = await session.api.request<VaultLinks>(parityEndpoints.vault.links(file.id));
			if (request === linksRequest) linkGroups = groupNoteLinks(links);
		} catch {
			if (request === linksRequest) linksError = 'Links are unavailable for this note.';
		} finally {
			if (request === linksRequest) linksLoading = false;
		}
	}

	/**
	 * Follow a link from the panel. A path search can hide the target, so clear
	 * it once and reload. A Space filter is the page's own scope, so a note
	 * outside it is reported rather than silently unfiltering the listing.
	 */
	async function openLinkedNote(path: string) {
		let target = files.find((file) => file.path === path);
		if (!target && query.trim()) {
			query = '';
			await loadFiles();
			target = feed.files.find((file) => file.path === path);
		}
		if (!target) {
			readError = spaceFilter
				? `“${path}” is not in this Space. Show all notes to open it.`
				: `No vault file at “${path}” — it may have been moved or deleted.`;
			return;
		}
		focusLine = null;
		await readFile(target);
	}

	/** Backlog E8.4: a properties edit saved; show the new row and text. */
	async function propertiesSaved(file: VaultFile) {
		selected = file;
		try {
			body = await session.api.requestText(parityEndpoints.vault.file(file.path));
		} catch (err) {
			readError = err instanceof Error ? err.message : 'Could not read this file.';
		}
	}

	/** Backlog E8.4: the note changed elsewhere; reload its row and text. */
	async function reloadSelected() {
		if (!selected) return;
		const path = selected.path;
		try {
			const found = await session.api.request<VaultListResponse>(
				parityEndpoints.vault.files({ q: path, limit: 50 }),
				{ responseKeys: 'asIs' }
			);
			const fresh = found.files.find((f) => f.path === path);
			if (fresh) await propertiesSaved(fresh);
		} catch {
			// The panel already says the note changed; a later edit retries.
		}
	}

	async function readFile(file: VaultFile) {
		if (file.path !== pinnedPath) pinnedPath = null;
		editing = false;
		selected = file;
		body = '';
		readError = null;
		// Its bytes are not text; `VaultImage` loads them.
		reading = !isImagePath(file.path);
		if (!reading) return;
		void loadLinks(file);
		try {
			body = await session.api.requestText(parityEndpoints.vault.file(file.path));
		} catch (err) {
			readError = err instanceof Error ? err.message : 'Could not read this file.';
		} finally {
			reading = false;
		}
	}

	/** Scroll the cited line into view once the source view has rendered. */
	async function revealFocusLine() {
		await tick();
		document.getElementById(`vault-line-${focusLine}`)?.scrollIntoView({
			block: 'center',
			// The line still gets revealed; it just does not travel there.
			behavior: shouldReduceMotion() ? 'auto' : 'smooth'
		});
	}

	/**
	 * Honour `?path=&line=` from a citation chip. Runs after the listing loads
	 * because the reader needs the `VaultFile` row, not just a path string.
	 */
	async function openFromQuery() {
		const path = page.url.searchParams.get('path');
		if (!path) return;
		// A link may carry the name in NFD (copied from a macOS file name) while
		// the server stores NFC; a file stored before that rule keeps its bytes.
		const target = findByPath(files, path);
		if (!target) {
			// The citation outlived the document, or it belongs to a memory with
			// no file. Say so rather than silently showing the wrong thing.
			readError = `No vault file at “${path}” — it may have been moved or deleted.`;
			return;
		}
		const line = Number(page.url.searchParams.get('line'));
		focusLine = Number.isFinite(line) && line > 0 ? line : null;
		if (focusLine !== null) viewMode = 'source';
		await readFile(target);
		if (focusLine !== null) await revealFocusLine();
	}

	/**
	 * Load on mount, and again whenever `?space=` changes — clearing the filter
	 * is a same-route navigation, so the component is reused and nothing would
	 * refetch on its own.
	 *
	 * Both flags are plain `let`, not `$state`: writing them must not feed back
	 * into this effect. `untrack` keeps the dependency list to `spaceFilter`
	 * alone — `loadFiles` reads `query` synchronously while building the
	 * request, which would otherwise refetch the whole listing on every
	 * keystroke in the search box.
	 */
	let citationHandled = false;
	let loadedSpace: string | null | undefined;

	async function syncListing() {
		await loadFiles();
		// The citation deep-link is a one-shot for the navigation that carried it.
		if (citationHandled) return;
		citationHandled = true;
		await openFromQuery();
	}

	/** Open a note the server just handed back, listed or not. */
	async function showNote(file: VaultFile) {
		pinnedPath = file.path;
		await loadFiles({ silent: true });
		await readFile(feed.files.find((row) => row.path === file.path) ?? file);
	}

	/** Backlog E5.2: a blank note in the inbox, opened in the editor. */
	async function newNote() {
		creatingNote = true;
		try {
			const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
			const path = `inbox/Untitled-${stamp}.md`;
			const text = '# Untitled\n\n';
			await createNote(session.api, path, text);
			await showNote({
				id: '',
				path,
				contentType: 'text/markdown',
				sizeBytes: text.length
			} as VaultFile);
			editing = true;
		} catch (err) {
			toast.error(errorText(err, 'Could not create a note.'));
		} finally {
			creatingNote = false;
		}
	}

	/**
	 * The editor renamed the note at `from`: follow it to its new path. The
	 * answer can arrive after another note was opened; the list is refreshed
	 * then, and the selection left where the user put it.
	 */
	async function noteRenamed(file: VaultFile, from: string) {
		if (selected?.path === from) {
			pinnedPath = file.path;
			selected = file;
		}
		await loadFiles({ silent: true });
	}

	/**
	 * The editor saved `text` to the note at `path`. A save made as the editor
	 * closed answers after the next note is on screen, and its text is not
	 * that note's.
	 */
	function noteSaved(path: string, text: string) {
		if (selected?.path === path) body = text;
	}

	/** Backlog E6.3: today's note, created from the daily template if needed. */
	async function openToday() {
		openingDaily = true;
		try {
			await showNote(await openDailyNote(session.api));
		} catch (err) {
			toast.error(errorText(err, "Could not open today's note."));
		} finally {
			openingDaily = false;
		}
	}

	function errorText(err: unknown, fallback: string): string {
		if (isAPIError(err)) return apiErrorMessage(err);
		return err instanceof Error ? err.message : fallback;
	}

	/**
	 * A delete moves the file to the Trash (backlog E3), so it needs no
	 * confirmation: the toast offers Undo, and the Trash keeps it 30 days.
	 */
	async function moveToTrash(file: VaultFile) {
		trashing = true;
		try {
			await session.api.request<void>(parityEndpoints.vault.file(file.path), { method: 'DELETE' });
			if (selected?.path === file.path) {
				selected = null;
				body = '';
				linkGroups = null;
			}
			await loadFiles({ silent: true });
			toast.success(`Moved ${file.path} to Trash`, {
				action: { label: 'Undo', onClick: () => void undoTrash(file.path) }
			});
		} catch (err) {
			toast.error(errorText(err, 'Could not move the file to Trash.'));
		} finally {
			trashing = false;
		}
	}

	async function undoTrash(path: string) {
		try {
			const list = await session.api.request<VaultTrashList>(parityEndpoints.vault.trash());
			const item = newestForPath(list.items, path);
			if (!item) {
				toast.error('Could not find that file in the Trash.');
				return;
			}
			const restored = await session.api.request<VaultFile>(
				parityEndpoints.vault.trashRestore(item.id),
				{ method: 'POST' }
			);
			await loadFiles({ silent: true });
			toast.success(restoredMessage(item, restored.path));
		} catch (err) {
			toast.error(errorText(err, 'Could not restore the file.'));
		}
	}

	$effect(() => {
		const space = spaceFilter;
		if (space === loadedSpace) return;
		loadedSpace = space;
		untrack(() => void syncListing());
	});

	/**
	 * A note captured on the phone is on the server the moment it syncs; this is
	 * what puts it in front of a tab that was already open. Silent, so a refresh
	 * you did not ask for never flashes the listing.
	 */
	$effect(() => startRevalidation(() => loadFiles({ silent: true, newest: true })).stop);
</script>

<div class="mx-auto flex max-w-7xl flex-col gap-6">
	<PageHeader title="Vault" description="Browse, read, and export every note in your vault.">
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void openToday()}
			disabled={openingDaily}
		>
			<CalendarDays class="size-3.5" />
			Today's note
		</Button>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void newNote()}
			disabled={creatingNote}
		>
			<Plus class="size-3.5" />
			New note
		</Button>
		<Button variant="outline" size="sm" class="gap-1" onclick={() => (templateDialogOpen = true)}>
			<FilePlus2 class="size-3.5" />
			New from template
		</Button>
		<ExportVaultButton label="Export vault" />
		{#if propertyTypes}
			<Button variant="outline" size="sm" class="gap-1" href={resolve('vault/table')}>
				<Table2 class="size-3.5" />
				Table
			</Button>
		{/if}
		<Button variant="outline" size="sm" class="gap-1" href={resolve('vault/trash')}>
			<Trash2 class="size-3.5" />
			Trash
		</Button>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void loadFiles()}
			disabled={feed.loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	{#if spaceFilter}
		<div
			class="border-border/80 bg-card/50 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-sm"
		>
			<span class="text-muted-foreground">Showing notes in</span>
			<span class="font-mono font-medium">{spaceFilter}</span>

			<Button variant="ghost" size="sm" class="ml-auto" href={resolve('vault')}
				>Show all notes</Button
			>
		</div>
	{/if}

	<div class="grid gap-3 sm:grid-cols-3">
		<MetricTile label="Files" value={`${files.length}${more}`} />
		<MetricTile label="Markdown notes" value={`${markdownFiles}${more}`} />
		<MetricTile label="Stored bytes" value={`${formatBytes(totalBytes)}${more}`} />
	</div>

	<form
		class="flex max-w-xl gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void loadFiles();
		}}
	>
		<Input placeholder="Search paths" bind:value={query} />
		<Button type="submit" class="gap-1">
			<Search class="size-3.5" />
			Search
		</Button>
	</form>

	<StatePanel
		loading={feed.loading}
		error={files.length === 0 ? feed.error : null}
		empty={files.length === 0}
		emptyTitle="No vault files found"
		onRetry={() => void loadFiles()}
	>
		<div class="grid min-h-[36rem] gap-4 lg:grid-cols-[minmax(18rem,24rem)_1fr]">
			<div class="border-border/70 bg-card/30 overflow-hidden rounded-lg border">
				<div class="border-b border-border/70 px-3 py-2 text-xs font-medium text-muted-foreground">
					{files.length}{more} files
				</div>
				{#if feed.error}
					<p class="text-destructive border-b border-border/70 px-3 py-2 text-xs" role="alert">
						{feed.error}
					</p>
				{/if}
				<div class="max-h-[40rem] overflow-auto">
					{#each files as file (file.id)}
						<button
							type="button"
							class="hover:bg-muted/40 flex w-full flex-col gap-1 border-b border-border/40 px-3 py-3 text-left transition-colors {selected?.path ===
							file.path
								? 'bg-primary/10 text-primary'
								: ''}"
							onclick={() => void readFile(file)}
						>
							<span class="truncate text-sm font-medium">{truncateMiddle(file.path, 54)}</span>
							<span class="text-muted-foreground text-xs"
								>{formatBytes(file.sizeBytes)} · {formatDateTime(file.createdAt)}</span
							>
						</button>
					{/each}
					{#if feed.hasMore}
						<div class="flex justify-center p-3">
							<Button
								variant="outline"
								size="sm"
								disabled={feed.loadingMore}
								onclick={() => void feed.loadMore()}
							>
								{feed.loadingMore ? 'Loading…' : 'Show more files'}
							</Button>
						</div>
					{/if}
				</div>
			</div>

			<div class="border-border/70 bg-card/40 min-w-0 rounded-lg border">
				{#if selected}
					<div class="border-b border-border/70 flex items-start justify-between gap-3 px-4 py-3">
						<div class="min-w-0">
							<p class="truncate font-medium">{selected.path}</p>
							<p class="text-muted-foreground text-xs">
								{selected.contentType} · {formatBytes(selected.sizeBytes)}{#if focusLine}
									· cited at line {focusLine}{/if}
							</p>
						</div>
						<div class="flex shrink-0 items-center gap-2">
							{#if !editing}
								<Button
									variant="ghost"
									size="sm"
									class="gap-1"
									aria-label="History of {selected.path}"
									onclick={() => (historyOpen = true)}
								>
									<History class="size-3.5" />
									History
								</Button>
							{/if}
							<Button
								variant="ghost"
								size="sm"
								class="gap-1"
								aria-label="Move {selected.path} to Trash"
								disabled={trashing}
								onclick={() => selected && void moveToTrash(selected)}
							>
								<Trash2 class="size-3.5" />
								Move to Trash
							</Button>
							{#if !editing && canEditOnWeb(selected)}
								<Button
									variant="outline"
									size="sm"
									class="gap-1"
									aria-label="Edit {selected.path}"
									disabled={reading || readError !== null}
									onclick={() => (editing = true)}
								>
									<Pencil class="size-3.5" />
									Edit
								</Button>
							{/if}
							{#if isMarkdown && !editing}
								<div
									class="border-border/70 flex shrink-0 overflow-hidden rounded-md border text-xs"
								>
									<button
										type="button"
										class="px-2 py-1 transition-colors {viewMode === 'rendered'
											? 'bg-primary/15 text-primary'
											: 'hover:bg-muted/40'}"
										onclick={() => (viewMode = 'rendered')}>Rendered</button
									>

									<button
										type="button"
										class="px-2 py-1 transition-colors {viewMode === 'source'
											? 'bg-primary/15 text-primary'
											: 'hover:bg-muted/40'}"
										onclick={() => {
											viewMode = 'source';
											if (focusLine) void revealFocusLine();
										}}>Source</button
									>
								</div>
							{/if}
						</div>
					</div>
					<div class="max-h-[40rem] overflow-auto p-4">
						{#if reading}
							<p class="text-muted-foreground text-sm">Loading file…</p>
						{:else if editing && selected}
							{#key selected.path}
								<NoteEditorPanel
									file={selected}
									initialText={body}
									onSaved={noteSaved}
									onRenamed={(file, from) => void noteRenamed(file, from)}
									onClose={() => {
										editing = false;
										if (selected) void loadLinks(selected);
									}}
								/>
							{/key}
						{:else if readError}
							<p class="text-destructive text-sm">{readError}</p>
						{:else if isMarkdown && viewMode === 'rendered'}
							{#if propertyTypes && selected}
								<PropertiesPanel
									file={selected}
									types={propertyTypes}
									onUpdated={(file) => void propertiesSaved(file)}
									onConflict={() => void reloadSelected()}
								/>
							{/if}
							<NoteContent
								source={renderedBody}
								path={selected?.path ?? ''}
								spaceId={selected?.spaceId}
							/>
						{:else if isImage && selected}
							<VaultImage path={selected.path} />
						{:else}
							<!-- Line-numbered source. A cited range only means something
							     against the lines a reader can actually count. -->
							<ol class="font-mono text-xs leading-relaxed">
								{#each sourceLines as line, index (index)}
									{@const lineNumber = index + 1}
									<li
										id="vault-line-{lineNumber}"
										class="flex gap-3 {lineNumber === focusLine
											? 'bg-primary/15 -mx-2 rounded px-2'
											: ''}"
									>
										<span class="text-muted-foreground/60 w-10 shrink-0 select-none text-right"
											>{lineNumber}</span
										>
										<span class="break-words whitespace-pre-wrap">{line}</span>
									</li>
								{/each}
							</ol>
						{/if}
					</div>
				{:else}
					<div
						class="flex min-h-[24rem] items-center justify-center p-6 text-sm text-muted-foreground"
					>
						Select a file to preview it.
					</div>
				{/if}
				{#if selected && isMarkdown}
					<NoteLinksPanel
						groups={linkGroups}
						loading={linksLoading}
						error={linksError}
						onOpen={(path) => void openLinkedNote(path)}
					/>
				{/if}
			</div>
		</div>
	</StatePanel>
</div>

<NewFromTemplateDialog bind:open={templateDialogOpen} onCreated={(file) => void showNote(file)} />
{#if selected}
	<NoteHistoryDrawer
		bind:open={historyOpen}
		file={selected}
		currentText={readError ? null : body}
		isText={isMarkdown || selected.contentType.startsWith('text/')}
		onRestored={(file) => void readFile(file)}
	/>
{/if}
