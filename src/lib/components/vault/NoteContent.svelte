<script lang="ts">
	/** A note's markdown with its images. See `#lib/vault/note-markdown.ts`. */
	import { Button } from '#lib/components/ui/button/index.js';
	import MarkdownFrame from '#lib/components/chat/MarkdownFrame.svelte';
	import { renderNoteMarkdown } from '#lib/vault/note-markdown.js';
	import {
		alwaysShowsRemoteImages,
		remoteAddresses,
		setAlwaysShowRemoteImages,
		showRemoteImages,
		showVaultImages
	} from '#lib/vault/note-images.js';
	import { session } from '#lib/stores/session.svelte.js';

	interface Props {
		source: string;
		/** Where the note is: image paths are relative to it. */
		path: string;
		spaceId?: string | null;
	}

	let { source, path, spaceId = null }: Props = $props();

	const html = $derived(renderNoteMarkdown(source));
	let root = $state<HTMLElement>();
	let remoteCount = $state(0);
	let always = $state(alwaysShowsRemoteImages());
	/**
	 * What "Show images" was pressed for: this note with these addresses. Another
	 * note asks again, and so does this one once it holds an address the reader
	 * has not agreed to, such as one an AI or another device just wrote.
	 */
	let shownFor = $state<string | null>(null);
	let current = $state('');
	const showRemote = $derived(always || shownFor === current);

	// Both run again when `html` changes: the elements they filled are gone.
	$effect(() => {
		void html;
		if (root) return showVaultImages(root, session.api, { path, spaceId });
	});
	$effect(() => {
		void html;
		if (!root) return;
		const addresses = remoteAddresses(root);
		const key = JSON.stringify([path, ...addresses]);
		remoteCount = addresses.length;
		current = key;
		// Against `key`, not `showRemote`: that still speaks for the old text.
		return showRemoteImages(root, always || shownFor === key);
	});

	function setAlways(next: boolean) {
		always = next;
		if (!next) shownFor = null;
		setAlwaysShowRemoteImages(next);
	}

	const images = $derived(remoteCount === 1 ? '1 image' : `${remoteCount} images`);
</script>

{#if remoteCount > 0}
	<div
		class="border-border/70 bg-muted/30 text-muted-foreground mb-4 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs"
		data-testid="remote-images"
	>
		{#if showRemote}
			<p class="min-w-0 flex-1">{images} from other sites.</p>
			<Button size="sm" variant="ghost" onclick={() => setAlways(false)}>Hide images</Button>
		{:else}
			<p class="min-w-0 flex-1">
				{images} from other sites not loaded. Loading tells those sites that you opened this note.
			</p>
			<Button size="sm" variant="outline" onclick={() => (shownFor = current)}>Show images</Button>
			<Button size="sm" variant="ghost" onclick={() => setAlways(true)}>Always show</Button>
		{/if}
	</div>
{/if}
<div bind:this={root} class="note-content">
	<MarkdownFrame {html} />
</div>

<style>
	.note-content :global(img) {
		max-width: 100%;
		height: auto;
		border-radius: 0.375rem;
	}
	/* No picture yet, or none to show: a box the size of its text. */
	.note-content :global(img[data-state]) {
		display: inline-block;
		min-width: 6rem;
		min-height: 2rem;
		padding: 0.375rem 0.625rem;
		border: 1px dashed var(--border);
		color: var(--muted-foreground);
		font-size: 0.75rem;
	}
	/* A to-do item has its box in place of the bullet. */
	.note-content :global(li:has(> input[type='checkbox'], > p > input[type='checkbox'])) {
		list-style: none;
	}
	.note-content :global(input[type='checkbox']) {
		margin-inline: -1.35em 0.35em;
		vertical-align: middle;
		accent-color: var(--primary);
	}
</style>
