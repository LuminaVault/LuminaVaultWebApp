<script lang="ts">
	/**
	 * Rename and delete for one row of a `VaultFeed`.
	 *
	 * Lives next to the feed rather than inside a list component because both
	 * the capture home and the vault page render the same rows from the same
	 * feed; a second copy of the delete flow would drift from the first.
	 *
	 * Delete is a window, not an undo. The server has no undelete — the same
	 * request drops the memories derived from the file — so the row goes off
	 * screen immediately and the request is only sent once the toast expires.
	 * `UNDO_WINDOW_MS` is that toast's lifetime and the feed's delay; they are
	 * one number because a toast that outlives the window offers an Undo that
	 * silently does nothing.
	 */
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import type { VaultFile } from '#lib/parity/types.js';
	import type { VaultFeed } from '#lib/vault/vault-feed.svelte.js';
	import { renameTarget } from '#lib/vault/names.js';
	import { Pencil, Trash2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	const UNDO_WINDOW_MS = 6_000;

	let { feed, file, label }: { feed: VaultFeed; file: VaultFile; label: string } = $props();

	let renaming = $state(false);
	let draft = $state('');
	let saving = $state(false);

	let renameError = $state<string | null>(null);
	const uid = $props.id();
	const errorId = `${uid}-rename-error`;

	function basename(path: string): string {
		return path.slice(path.lastIndexOf('/') + 1);
	}

	function openRename() {
		draft = basename(file.path);
		renameError = null;
		renaming = true;
	}

	/**
	 * The same rule as the editor's name field (`renameTarget`): the folder and
	 * the extension stay, a name the server takes is sent as typed, and any
	 * other is made legal first (`Plan (v2)` → `Plan v2.md`). A slash becomes
	 * "-": moving to another folder is not a rename. If the server still
	 * refuses, its reason shows here and the dialog stays open.
	 */
	async function commitRename() {
		const target = renameTarget(file.path, draft);
		if (target.kind === 'unchanged') {
			renaming = false;
			return;
		}
		if (target.kind === 'invalid') {
			renameError = 'Use at least one letter or number in the name.';
			return;
		}
		saving = true;
		renameError = null;
		const ok = await feed.rename(file.path, target.path);
		saving = false;
		if (ok) {
			renaming = false;
			toast.success('Renamed.');
		} else {
			renameError = feed.error ?? 'Could not rename that.';
		}
	}

	function remove() {
		const path = file.path;
		feed.remove(path, { delayMs: UNDO_WINDOW_MS });
		toast('Deleted.', {
			duration: UNDO_WINDOW_MS,
			action: {
				label: 'Undo',
				onClick: () => {
					if (feed.undoRemove(path)) toast.success('Restored.');
				}
			}
		});
	}
</script>

<div class="flex shrink-0 items-center gap-0.5">
	<Button
		variant="ghost"
		size="icon"
		class="size-7"
		aria-label="Rename {label}"
		onclick={openRename}
	>
		<Pencil class="size-3.5" />
	</Button>
	<Button
		variant="ghost"
		size="icon"
		class="text-muted-foreground hover:text-destructive size-7"
		aria-label="Delete {label}"
		onclick={remove}
	>
		<Trash2 class="size-3.5" />
	</Button>
</div>

<Dialog.Root bind:open={renaming}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Rename</Dialog.Title>
			<Dialog.Description>
				This changes the filename in your vault. It stays in the same folder.
			</Dialog.Description>
		</Dialog.Header>
		<Input
			bind:value={draft}
			aria-label="New filename"
			aria-invalid={renameError ? true : undefined}
			aria-describedby={renameError ? errorId : undefined}
			oninput={() => (renameError = null)}
			onkeydown={(event: KeyboardEvent) => {
				if (event.key === 'Enter') {
					event.preventDefault();
					void commitRename();
				}
			}}
		/>
		{#if renameError}
			<p id={errorId} class="text-destructive text-sm" role="alert">{renameError}</p>
		{/if}
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (renaming = false)}>Cancel</Button>
			<Button onclick={() => void commitRename()} disabled={saving}>
				{saving ? 'Renaming…' : 'Rename'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
