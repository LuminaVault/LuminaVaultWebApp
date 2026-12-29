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
	import { editableName, keepConflictCopy, renamedPath } from '#lib/vault/editor.js';
	import type { ImageSink } from '#lib/vault/image-drop.js';
	import { imageEmbed, uploadNoteImage } from '#lib/vault/image-upload.js';
	import { pinnedToVault } from '#lib/vault/pinned-api.js';
	import { NoteSaver } from '#lib/vault/note-saver.js';

	interface Props {
		file: VaultFile;
		initialText: string;
		/**
		 * The text now on the server for the note at `path`, after a save or a
		 * reload. It can arrive after this panel is gone and another note is
		 * open (a save made on the way out), so the page must check `path`.
		 */
		onSaved: (path: string, text: string, sha256: string) => void;
		/** The note that was at `from` is now `file`. Can arrive late, as above. */
		onRenamed: (file: VaultFile, from: string) => void;
		onClose: () => void;
	}

	let { file, initialText, onSaved, onRenamed, onClose }: Props = $props();

	/**
	 * The note this panel edits. The vault page keys the panel on the path, so
	 * it never changes here; read once because the `file` prop follows the
	 * page's selection, which has already moved on by the time a save made on
	 * the way out (or one in flight then) runs. Nothing below reads `file.path`
	 * for a request.
	 */
	const notePath = untrack(() => file.path);
	/** The vault this note is in, whatever is active by the time a request runs. */
	const api = untrack(() => pinnedToVault(session.api, session.activeVaultId));
	/** Set when the panel goes away: nothing new is started for it after that. */
	let destroyed = false;
	let editor = $state<MarkdownEditor>();
	let name = $state(untrack(() => editableName(notePath)));
	let renaming = $state(false);
	let renameError = $state<string | null>(null);

	// The editor owns the text from here on; later prop changes don't reset it.
	// Made at declaration: the child editor mounts before this onMount runs.
	let text = $state(untrack(() => initialText));
	/** The save queue. It outlives the panel: see `note-saver.ts`. */
	const saver = new NoteSaver({
		api,
		path: notePath,
		initialText: untrack(() => initialText),
		onView: (next) => (view = next),
		onSaved: (saved, sha256) => onSaved(notePath, saved, sha256),
		keepCopy
	});
	let view = $state(saver.view);
	const status = $derived(view.status);
	const theirs = $derived(view.theirs);
	const errorMessage = $derived(renameError ?? view.errorMessage);

	/** Backlog E5.3: notes for `[[` suggestions. `q` matches anywhere in the path. */
	const links: WikilinkSource = {
		searchPaths: async (query) =>
			(
				await api.request<VaultListResponse>(
					parityEndpoints.vault.files({ q: query || undefined, limit: 50 })
				)
			).files.map((f) => f.path),
		readNote: (path) => api.requestText(parityEndpoints.vault.file(path))
	};

	const spaceId = untrack(() => file.spaceId);
	let uploading = $state(0);
	let picker = $state<HTMLInputElement>();
	/** Images go beside the note: its Space, or the inbox. */
	const images: ImageSink = {
		add: async (image) => {
			if (destroyed) return null;
			uploading += 1;
			try {
				const path = await uploadNoteImage(api, image, spaceId);
				if (destroyed)
					toast.info(`${path} was saved, but the note was closed before it was added.`);
				return imageEmbed(path);
			} catch (err) {
				toast.error(err instanceof Error ? err.message : 'Could not add the image.');
				return null;
			} finally {
				uploading -= 1;
			}
		}
	};

	async function picked(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		// Emptied, so the same file can be picked again.
		event.currentTarget.value = '';
		await editor?.addImages(files);
	}

	onMount(() => {
		const retry = () => saver.retryNow();
		window.addEventListener('beforeunload', warnUnsaved);
		window.addEventListener('online', retry);
		return () => {
			window.removeEventListener('beforeunload', warnUnsaved);
			window.removeEventListener('online', retry);
		};
	});

	onDestroy(() => {
		destroyed = true;
		// Switching notes or leaving the page still saves what was typed.
		saver.dispose();
	});

	/**
	 * The last resort for text that could not be saved to its note once the
	 * panel is gone: a note of its own, and failing that the clipboard.
	 */
	async function keepCopy(mine: string) {
		const from = notePath;
		try {
			const path = await keepConflictCopy(api, { path: from }, mine);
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
		if (saver.unsaved || uploading > 0) event.preventDefault();
	}

	function changed(next: string) {
		text = next;
		renameError = null;
		saver.changed(next);
	}

	async function takeTheirs() {
		if (theirs === null) return;
		try {
			await navigator.clipboard?.writeText(text);
		} catch {
			// The clipboard can be refused; undo in the editor still has this text.
		}
		const server = saver.takeTheirs();
		if (server === null) return;
		// One edit in the editor's history, so undo brings this version back.
		if (editor) editor.replaceText(server);
		else text = server;
	}

	async function done() {
		await saver.save();
		if (saver.status === 'saved') onClose();
	}

	async function rename(event: SubmitEvent) {
		event.preventDefault();
		// Blur fires as the panel is torn down, too.
		if (destroyed) return;
		const next = renamedPath(notePath, name);
		if (!next) {
			name = editableName(notePath);
			return;
		}
		await saver.save();
		// Opening another note blurs the name field, which submits this form,
		// and the panel may be gone by the time the save above returns (it waits
		// for the opening hash even with nothing to send). The rename still
		// applies to this panel's own note: it moves `notePath`, never whatever
		// is selected now, and the page only re-selects when `notePath` is still
		// on screen. A save that did not land leaves the rename undone.
		if (saver.status !== 'saved') return;
		renaming = true;
		renameError = null;
		try {
			const moved = await api.request<VaultFile>(parityEndpoints.vault.move(), {
				method: 'POST',
				body: { path: notePath, newPath: next }
			});
			onRenamed(moved, notePath);
		} catch (err) {
			renameError =
				isAPIError(err) && err.kind === 'httpError' && err.statusCode === 409
					? 'A note with that name already exists.'
					: isAPIError(err)
						? apiErrorMessage(err)
						: 'Could not rename the note.';
			name = editableName(notePath);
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
		<input
			bind:this={picker}
			type="file"
			accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif"
			multiple
			class="hidden"
			aria-label="Images to add"
			onchange={(event) => void picked(event)}
		/>
		<Button size="sm" variant="outline" onclick={() => picker?.click()}>Add image</Button>
		<Button
			size="sm"
			variant="outline"
			onclick={() => void saver.save()}
			disabled={status !== 'dirty' && status !== 'error'}>Save</Button
		>
		<Button size="sm" onclick={() => void done()} disabled={status === 'saving' || uploading > 0}
			>{uploading > 0 ? 'Adding image…' : 'Done'}</Button
		>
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
					{#if view.unchecked}
						The server could not match the two versions, so keeping yours replaces theirs.
					{/if}
				{:else if view.loadingTheirs}
					Loading their version…
				{:else}
					Their version could not be loaded. Keeping yours replaces it.
				{/if}
			</p>
			{#if theirs !== null && text !== view.mineAtConflict}
				<Button size="sm" onclick={() => void saver.save(true)}>Save merged</Button>
			{:else}
				<Button
					size="sm"
					variant="destructive"
					disabled={view.loadingTheirs}
					onclick={() => void saver.save(true)}>Keep mine</Button
				>
			{/if}
			{#if theirs !== null}
				<Button size="sm" variant="outline" onclick={() => void takeTheirs()}>Take theirs</Button>
			{:else if !view.loadingTheirs}
				<Button size="sm" variant="outline" onclick={() => void saver.openConflict(null)}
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
		label="Edit {notePath}"
		onChange={changed}
		onSave={() => void saver.save()}
		{links}
		{images}
		mergeWith={theirs ?? undefined}
	/>
</div>
