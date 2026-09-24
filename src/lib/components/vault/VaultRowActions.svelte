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
	import { Pencil, Trash2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	const UNDO_WINDOW_MS = 6_000;

	let { feed, file, label }: { feed: VaultFeed; file: VaultFile; label: string } = $props();

	let renaming = $state(false);
	let draft = $state('');
	let saving = $state(false);

	/** Everything up to the last slash — the part rename must not change. */
	function directory(path: string): string {
		const cut = path.lastIndexOf('/');
		return cut < 0 ? '' : path.slice(0, cut + 1);
	}

	function basename(path: string): string {
		return path.slice(path.lastIndexOf('/') + 1);
	}

	function openRename() {
		draft = basename(file.path);
		renaming = true;
	}

	async function commitRename() {
		const name = draft.trim();
		// A name with a slash in it would move the file to another folder, which
		// is a different operation with different failure modes. Keep rename to
		// renaming.
		if (!name || name.includes('/') || name === basename(file.path)) {
			renaming = false;
			return;
		}
		saving = true;
		const ok = await feed.rename(file.path, directory(file.path) + name);
		saving = false;
		if (ok) {
			renaming = false;
			toast.success('Renamed.');
		} else {
			toast.error(feed.error ?? 'Could not rename that.');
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
			onkeydown={(event: KeyboardEvent) => {
				if (event.key === 'Enter') {
					event.preventDefault();
					void commitRename();
				}
			}}
		/>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (renaming = false)}>Cancel</Button>
			<Button onclick={() => void commitRename()} disabled={saving}>
				{saving ? 'Renaming…' : 'Rename'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
