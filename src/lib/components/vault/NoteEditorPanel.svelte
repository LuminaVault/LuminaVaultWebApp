<script lang="ts">
	/**
	 * Backlog E5.2: edit a note in place. Autosaves after a pause in typing and
	 * on Cmd/Ctrl+S, always with `If-Match` (E5.1) so a save never silently
	 * overwrites an edit made on another device.
	 *
	 * On a conflict (412) the editor turns into a merge view: the server's text
	 * is shown against this one, and the user keeps theirs, takes the other, or
	 * edits until it reads right. The result is saved with `If-Match` of the
	 * version it was merged against, so a third save in between is caught too.
	 * What was typed here is never dropped: it stays in the editor until the
	 * user chooses, "take theirs" is one undo step (and a clipboard copy), and
	 * closing the editor mid-conflict saves it as a separate note.
	 */
	import { onDestroy, onMount, untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import MarkdownEditor from './MarkdownEditor.svelte';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import type { VaultFile, VaultListResponse } from '#lib/parity/types.js';
	import type { WikilinkSource } from '#lib/vault/wikilink-extension.js';
	import { session } from '#lib/stores/session.svelte.js';
	import {
		AUTOSAVE_DELAY_MS,
		editableName,
		keepConflictCopy,
		loadServerVersion,
		NoteConflictError,
		renamedPath,
		saveNote,
		sha256Hex
	} from '#lib/vault/editor.js';

	interface Props {
		file: VaultFile;
		initialText: string;
		/** The text now on the server, after a save or a reload. */
		onSaved: (text: string) => void;
		onRenamed: (file: VaultFile) => void;
		onClose: () => void;
	}

	let { file, initialText, onSaved, onRenamed, onClose }: Props = $props();

	type Status = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

	// The editor owns the text from here on; later prop changes don't reset it.
	// Set at declaration: the child editor mounts before this onMount runs.
	let text = $state(untrack(() => initialText));
	let savedText = untrack(() => initialText);
	let baseSha: string | null = null;
	let status = $state<Status>('saved');
	let errorMessage = $state<string | null>(null);
	let editor = $state<MarkdownEditor>();
	/** The server's text while a conflict is open and it could be loaded. */
	let theirs = $state<string | null>(null);
	/** This side's text when the conflict opened, to tell "mine" from "merged". */
	let mineAtConflict = $state('');
	/**
	 * The other version can't be compared (it would not load, or the server
	 * refused a save made against the very version it just served), so keeping
	 * this one replaces it without a check, as the only way left to save.
	 */
	let unchecked = $state(false);
	let loadingTheirs = $state(false);
	/**
	 * The note this panel edits. The vault page keys the panel on the path, so
	 * it never changes here; read once because the `file` prop follows the
	 * page's selection, which has already moved on by the time a save made on
	 * the way out (or one in flight then) runs.
	 */
	const notePath = untrack(() => file.path);
	/** Set when the panel goes away: a conflict then has nobody to show it to. */
	let destroyed = false;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let inFlight: Promise<void> | null = null;
	let name = $state(untrack(() => editableName(file.path)));

	/** Backlog E5.3: notes for `[[` suggestions. `q` matches anywhere in the path. */
	const links: WikilinkSource = {
		searchPaths: async (query) =>
			(
				await session.api.request<VaultListResponse>(
					parityEndpoints.vault.files({ q: query || undefined, limit: 50 })
				)
			).files.map((f) => f.path),
		readNote: (path) => session.api.requestText(parityEndpoints.vault.file(path))
	};
	let renaming = $state(false);

	onMount(() => {
		void sha256Hex(savedText).then((sha) => (baseSha = sha));
		window.addEventListener('beforeunload', warnUnsaved);
		return () => window.removeEventListener('beforeunload', warnUnsaved);
	});

	onDestroy(() => {
		destroyed = true;
		if (timer) clearTimeout(timer);
		if (text === savedText) return;
		// Switching notes or leaving the page still saves what was typed.
		if (status !== 'conflict') void save();
		// Mid-conflict there is nobody left to choose, and neither version may
		// be dropped: this one becomes a note of its own.
		else if (text !== theirs) void keepCopy(text);
	});

	async function keepCopy(mine: string) {
		const from = notePath;
		try {
			const path = await keepConflictCopy(session.api, { path: from }, mine);
			toast.success(`Your unsaved version of ${from} was kept as ${path}.`);
		} catch {
			try {
				await navigator.clipboard?.writeText(mine);
				toast.error(`Could not keep your unsaved version of ${from}. It is on the clipboard.`);
			} catch {
				toast.error(`Could not keep your unsaved version of ${from}.`);
			}
		}
	}

	function warnUnsaved(event: BeforeUnloadEvent) {
		if (text !== savedText) event.preventDefault();
	}

	function changed(next: string) {
		text = next;
		if (status === 'conflict') return;
		status = next === savedText ? 'saved' : 'dirty';
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
	}

	/**
	 * `resolve` is the user's answer to a conflict: save what is in the editor
	 * (theirs kept, or merged) over the version it was compared with.
	 */
	async function save(resolve = false): Promise<void> {
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
		if (inFlight) await inFlight;
		if (status === 'conflict' && !resolve) return;
		if (text === savedText && !resolve) return;
		const sending = text;
		const match = resolve && unchecked ? null : baseSha;
		status = 'saving';
		errorMessage = null;
		inFlight = (async () => {
			try {
				const result = await saveNote(session.api, { path: notePath }, sending, match);
				baseSha = result.sha256;
				savedText = sending;
				theirs = null;
				unchecked = false;
				status = text === savedText ? 'saved' : 'dirty';
				onSaved(sending);
				if (status === 'dirty') timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
			} catch (err) {
				if (err instanceof NoteConflictError && destroyed) {
					// The save made on the way out (or one already in flight then) met a
					// newer version, and the merge view is gone with the panel: keep
					// this text as a note of its own rather than drop it.
					status = 'conflict';
					await keepCopy(text);
				} else if (err instanceof NoteConflictError) {
					await openConflict(match);
				} else {
					status = 'error';
					errorMessage = isAPIError(err)
						? apiErrorMessage(err)
						: err instanceof Error
							? err.message
							: 'Could not save.';
				}
			}
		})();
		await inFlight;
		inFlight = null;
	}

	/**
	 * Loads the server's version and shows it against this one. `sentSha` is
	 * the `If-Match` the refused save carried.
	 */
	async function openConflict(sentSha: string | null) {
		status = 'conflict';
		errorMessage = null;
		loadingTheirs = true;
		const firstRound = theirs === null;
		try {
			const server = await loadServerVersion(session.api, { path: notePath });
			if (server.text === text) {
				// Both sides ended up with the same text: nothing to choose.
				baseSha = server.sha256;
				savedText = text;
				theirs = null;
				unchecked = false;
				status = 'saved';
				onSaved(text);
				return;
			}
			unchecked = sentSha !== null && sentSha === server.sha256;
			baseSha = server.sha256;
			if (firstRound) mineAtConflict = text;
			theirs = server.text;
		} catch {
			theirs = null;
			unchecked = true;
		} finally {
			loadingTheirs = false;
		}
	}

	async function takeTheirs() {
		if (theirs === null) return;
		const server = theirs;
		try {
			await navigator.clipboard?.writeText(text);
		} catch {
			// The clipboard can be refused; undo in the editor still has this text.
		}
		savedText = server;
		theirs = null;
		unchecked = false;
		status = 'saved';
		// One edit in the editor's history, so undo brings this version back.
		if (editor) editor.replaceText(server);
		else text = server;
		onSaved(server);
	}

	async function done() {
		await save();
		if (status === 'saved') onClose();
	}

	async function rename(event: SubmitEvent) {
		event.preventDefault();
		const next = renamedPath(file.path, name);
		if (!next) {
			name = editableName(file.path);
			return;
		}
		await save();
		if (status !== 'saved') return;
		renaming = true;
		try {
			const moved = await session.api.request<VaultFile>(parityEndpoints.vault.move(), {
				method: 'POST',
				body: { path: file.path, newPath: next }
			});
			onRenamed(moved);
		} catch (err) {
			errorMessage =
				isAPIError(err) && err.kind === 'httpError' && err.statusCode === 409
					? 'A note with that name already exists.'
					: isAPIError(err)
						? apiErrorMessage(err)
						: 'Could not rename the note.';
			name = editableName(file.path);
		} finally {
			renaming = false;
		}
	}

	const statusLabel = $derived(
		{
			saved: 'Saved',
			dirty: 'Unsaved changes',
			saving: 'Saving…',
			conflict: 'Changed somewhere else',
			error: 'Not saved'
		}[status]
	);
</script>

<div class="flex flex-col gap-3">
	<div class="flex flex-wrap items-center gap-2">
		<form class="flex min-w-0 flex-1 items-center gap-2" onsubmit={rename}>
			<Input
				bind:value={name}
				aria-label="Note name"
				class="h-8 max-w-xs"
				disabled={renaming}
				onblur={(event) => event.currentTarget.form?.requestSubmit()}
			/>
			<span class="text-muted-foreground text-xs">.md</span>
		</form>
		<span
			class="text-xs {status === 'conflict' || status === 'error'
				? 'text-destructive'
				: 'text-muted-foreground'}"
			role="status"
			data-testid="editor-status">{statusLabel}</span
		>
		<Button size="sm" variant="outline" onclick={() => void save()} disabled={status !== 'dirty'}
			>Save</Button
		>
		<Button size="sm" onclick={() => void done()} disabled={status === 'saving'}>Done</Button>
	</div>

	{#if status === 'conflict'}
		<div
			class="border-destructive/40 bg-destructive/10 flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm"
			role="alert"
		>
			<p class="min-w-0 flex-1">
				Someone saved this note after you opened it.
				{#if theirs !== null}
					Their text is shown in red above each change. Keep yours, take theirs, or edit until it
					reads right; nothing is saved until you choose.
					{#if unchecked}
						The server could not match the two versions, so keeping yours replaces theirs.
					{/if}
				{:else if loadingTheirs}
					Loading their version…
				{:else}
					Their version could not be loaded. Keeping yours replaces it.
				{/if}
			</p>
			{#if theirs !== null && text !== mineAtConflict}
				<Button size="sm" onclick={() => void save(true)}>Save merged</Button>
			{:else}
				<Button
					size="sm"
					variant="destructive"
					disabled={loadingTheirs}
					onclick={() => void save(true)}>Keep mine</Button
				>
			{/if}
			{#if theirs !== null}
				<Button size="sm" variant="outline" onclick={() => void takeTheirs()}>Take theirs</Button>
			{:else if !loadingTheirs}
				<Button size="sm" variant="outline" onclick={() => void openConflict(null)}
					>Try again</Button
				>
			{/if}
		</div>
	{/if}
	{#if errorMessage}
		<p class="text-destructive text-sm" role="alert">{errorMessage}</p>
	{/if}

	<MarkdownEditor
		bind:this={editor}
		value={text}
		label="Edit {file.path}"
		onChange={changed}
		onSave={() => void save()}
		{links}
		mergeWith={theirs ?? undefined}
	/>
</div>
