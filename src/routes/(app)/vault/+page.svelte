<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import ExportVaultButton from '#lib/components/vault/ExportVaultButton.svelte';
	import NoteContent from '#lib/components/vault/NoteContent.svelte';
	import NoteLinksPanel from '#lib/components/vault/NoteLinksPanel.svelte';
	import NewFromTemplateDialog from '#lib/components/vault/NewFromTemplateDialog.svelte';
	import NoteEditorPanel from '#lib/components/vault/NoteEditorPanel.svelte';
	import NoteHistoryDrawer from '#lib/components/vault/NoteHistoryDrawer.svelte';
	import PropertiesPanel from '#lib/components/vault/PropertiesPanel.svelte';
	import StoredFile from '#lib/components/vault/StoredFile.svelte';
	import VaultImage from '#lib/components/vault/VaultImage.svelte';
	import {
		loadPropertyTypes,
		stripFrontmatter,
		type PropertyTypes
	} from '#lib/vault/properties.js';
	import { shouldReduceMotion } from '#lib/motion.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { formatBytes, formatDateTime, truncateMiddle } from '#lib/parity/format.js';
	import type { VaultFile, VaultLinks, VaultTrashList } from '#lib/parity/types.js';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { newestForPath, restoredMessage } from '#lib/vault/trash.js';
	import { openDailyNote } from '#lib/vault/templates.js';
	import { canEditOnWeb, createNote } from '#lib/vault/editor.js';
	import { fileKind } from '#lib/vault/file-kind.js';
	import { findVaultFile } from '#lib/vault/find-file.js';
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
	/** A link led nowhere. Shown above the list: there may be no open note to show it in. */
	let openError = $state<string | null>(null);
	/** Goes up with every note opened, so a slow lookup cannot replace a later choice. */
	let openRequest = 0;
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
	 * A note this page just created or opened by path (daily note, template, link).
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

	const kind = $derived(selected ? fileKind(selected.path) : 'text');

	/** The totals count the files loaded so far; "+" says there are more. */
	const more = $derived(feed.hasMore ? '+' : '');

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
			openError = null;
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
	 * Open the note a link names, however old it is and whatever the list shows. A
	 * note outside the current Space opens too: the filter is cleared, out loud.
	 */
	async function openByPath(path: string, line: number | null = null) {
		const request = ++openRequest;
		openError = null;
		let target: VaultFile | undefined;
		let outsideSpace = false;
		try {
			target = await findVaultFile(session.api, files, path, { space: spaceFilter ?? undefined });
			if (!target && spaceFilter) {
				target = await findVaultFile(session.api, [], path);
				outsideSpace = target !== undefined;
			}
		} catch (err) {
			if (request === openRequest) openError = errorText(err, `Could not open “${path}”.`);
			return;
		}
		if (request !== openRequest) return;
		if (!target) {
			openError = `No vault file at “${path}”. It may have been moved or deleted.`;
			return;
		}
		// Before any reload: a note the list does not have is closed unless pinned.
		pinnedPath = target.path;
		if (outsideSpace) {
			// Reloaded here rather than by the effect, so the note opens after the list.
			loadedSpace = null;
			await goto(resolve('vault'), { replaceState: true, reset: false });
			await loadFiles();
			if (request !== openRequest) return;
			toast.info('That note is outside the Space, so all notes are shown.');
		}
		focusLine = line;
		if (line !== null) viewMode = 'source';
		await readFile(target);
		if (line !== null && selected?.path === target.path) await revealFocusLine();
	}

	/** Backlog E8.4: a properties edit saved; show the new row and text. */
	async function propertiesSaved(file: VaultFile) {
		feed.update(file.path, () => file);
		// The answer can arrive after another note was opened.
		if (selected?.path !== file.path) return;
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
			const fresh = await findVaultFile(session.api, [], path);
			if (fresh && selected?.path === path) await propertiesSaved(fresh);
		} catch {
			// The panel already says the note changed; a later edit retries.
		}
	}

	/**
	 * Read the row at `path` again after an edit: the text may have changed its
	 * properties. Only the row of the version on screen is taken, so a change made
	 * somewhere else is still refused, not written over.
	 */
	async function refreshRow(path: string) {
		try {
			const fresh = await findVaultFile(session.api, [], path);
			if (!fresh) return;
			feed.update(path, (row) => (row.sha256 === fresh.sha256 ? fresh : row));
			if (selected?.path === path && selected.sha256 === fresh.sha256) selected = fresh;
		} catch {
			// The row already has the saved version; only its properties can be old.
		}
	}

	async function readFile(file: VaultFile) {
		const left = editing ? selected?.path : undefined;
		if (file.path !== pinnedPath) pinnedPath = null;
		openRequest++;
		openError = null;
		editing = false;
		selected = file;
		body = '';
		readError = null;
		if (left && left !== file.path) void refreshRow(left);
		// Other bytes are not text; `VaultImage` and `StoredFile` load them.
		reading = fileKind(file.path) === 'text';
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

	/** Honour `?path=&line=` from a citation chip, after the listing loads. */
	async function openFromQuery() {
		const path = page.url.searchParams.get('path');
		if (!path) return;
		const line = Number(page.url.searchParams.get('line'));
		await openByPath(path, Number.isFinite(line) && line > 0 ? line : null);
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
	 * The editor saved `text` to the note at `path`; its version is now `sha256`,
	 * which the next property edit must name. A save made as the editor closed
	 * answers after the next note is on screen, and its text is not that note's.
	 */
	function noteSaved(path: string, text: string, sha256: string) {
		const saved = { sha256, sizeBytes: new TextEncoder().encode(text).length };
		feed.update(path, (row) => ({ ...row, ...saved }));
		if (selected?.path === path) {
			body = text;
			selected = { ...selected, ...saved };
		} else {
			void refreshRow(path);
		}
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

<div class="mx-auto flex w-full max-w-7xl flex-col gap-6">
	<PageHeader title="Vault">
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

	<form
		class="flex max-w-xl gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void loadFiles();
		}}
	>
		<Input placeholder="Search by name or folder" aria-label="Search files" bind:value={query} />
		<Button type="submit" class="gap-1">
			<Search class="size-3.5" />
			Search
		</Button>
	</form>

	{#if openError}
		<p
			class="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-4 py-3 text-sm"
			role="alert"
		>
			{openError}
		</p>
	{/if}

	<StatePanel
		loading={feed.loading}
		error={files.length === 0 ? feed.error : null}
		empty={files.length === 0}
		emptyTitle="No files found"
		onRetry={() => void loadFiles()}
	>
		<div class="grid min-h-[36rem] gap-4 lg:grid-cols-[minmax(18rem,24rem)_1fr]">
			<div class="border-border/70 bg-card/30 overflow-hidden rounded-lg border">
				<div class="border-b border-border/70 px-3 py-2 text-xs font-medium text-muted-foreground">
					{files.length}{more}
					{files.length === 1 && !more ? 'file' : 'files'}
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
							<span class="text-muted-foreground text-xs">{formatDateTime(file.createdAt)}</span>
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
							<p class="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
								<span>{formatBytes(selected.sizeBytes)}</span>
								{#if focusLine}<span>Cited at line {focusLine}</span>{/if}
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
										if (!selected) return;
										void loadLinks(selected);
										void refreshRow(selected.path);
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
						{:else if selected && kind === 'image'}
							<VaultImage path={selected.path} />
						{:else if selected && kind !== 'text'}
							<StoredFile path={selected.path} />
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
						onOpen={(path) => void openByPath(path)}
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
		onRestored={(file) => {
			feed.update(file.path, () => file);
			void readFile(file);
		}}
	/>
{/if}
