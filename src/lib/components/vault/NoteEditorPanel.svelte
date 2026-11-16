<script lang="ts">
	/**
	 * Backlog E5.2: edit a note in place. Autosaves after a pause in typing and
	 * on Cmd/Ctrl+S, always with `If-Match` (E5.1) so a save never silently
	 * overwrites an edit made on another device. On a conflict the user picks:
	 * keep this version, or load the other one (this text goes to the
	 * clipboard first, so nothing typed is lost).
	 */
	import { onDestroy, onMount, untrack } from 'svelte';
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
	let editorKey = $state(0);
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
		if (timer) clearTimeout(timer);
		// Switching notes or leaving the page still saves what was typed.
		if (text !== savedText && status !== 'conflict') void save();
	});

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

	/** `overwrite` skips the version check: "keep mine" after a conflict. */
	async function save(overwrite = false): Promise<void> {
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
		if (inFlight) await inFlight;
		if (status === 'conflict' && !overwrite) return;
		if (text === savedText && !overwrite) return;
		const sending = text;
		status = 'saving';
		errorMessage = null;
		inFlight = (async () => {
			try {
				const result = await saveNote(session.api, file, sending, overwrite ? null : baseSha);
				baseSha = result.sha256;
				savedText = sending;
				status = text === savedText ? 'saved' : 'dirty';
				onSaved(sending);
				if (status === 'dirty') timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
			} catch (err) {
				if (err instanceof NoteConflictError) {
					status = 'conflict';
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

	async function loadTheirs() {
		try {
			await navigator.clipboard?.writeText(text);
		} catch {
			// The clipboard can be refused; loading theirs is still what was asked.
		}
		try {
			const theirs = await session.api.requestText(parityEndpoints.vault.file(file.path));
			text = theirs;
			savedText = theirs;
			baseSha = await sha256Hex(theirs);
			status = 'saved';
			editorKey += 1;
			onSaved(theirs);
		} catch (err) {
			status = 'error';
			errorMessage = isAPIError(err) ? apiErrorMessage(err) : 'Could not load the other version.';
		}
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
				Someone saved this note after you opened it. Keep yours to replace theirs, or load theirs
				(your text is copied to the clipboard first).
			</p>
			<Button size="sm" variant="destructive" onclick={() => void save(true)}>Keep mine</Button>
			<Button size="sm" variant="outline" onclick={() => void loadTheirs()}>Load theirs</Button>
		</div>
	{/if}
	{#if errorMessage}
		<p class="text-destructive text-sm" role="alert">{errorMessage}</p>
	{/if}

	{#key editorKey}
		<MarkdownEditor
			value={text}
			label="Edit {file.path}"
			onChange={changed}
			onSave={() => void save()}
			{links}
		/>
	{/key}
</div>
