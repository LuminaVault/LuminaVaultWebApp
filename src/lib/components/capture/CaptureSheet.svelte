<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		Sheet,
		SheetContent,
		SheetDescription,
		SheetHeader,
		SheetTitle
	} from '#lib/components/ui/sheet/index.js';
	import { announceSave } from '#lib/capture/announce.js';
	import { captureNote, captureSafariLink, isProbablyUrl } from '#lib/capture/capture.js';
	import { toast } from 'svelte-sonner';
	import { FileUp, Link as LinkIcon, NotebookPen } from '@lucide/svelte';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	type Mode = 'note' | 'link';
	let mode = $state<Mode>('note');
	let noteText = $state('');
	let linkUrl = $state('');
	let saving = $state(false);

	const canSave = $derived(
		mode === 'note' ? noteText.trim().length > 0 : isProbablyUrl(linkUrl.trim())
	);

	function reset() {
		noteText = '';
		linkUrl = '';
		mode = 'note';
	}

	async function save() {
		if (!canSave || saving) return;
		saving = true;
		try {
			if (mode === 'note') {
				const { path, memoryId } = await captureNote(noteText);
				void announceSave('Saved to your vault.', memoryId, path);
			} else {
				const { path } = await captureSafariLink(linkUrl);
				// The file exists now; the page behind it is fetched afterwards.
				toast.success('Link saved.', { description: path });
			}
			reset();
			open = false;
		} catch (cause) {
			// Surfaced, not swallowed: a capture that silently vanishes is worse
			// than one that fails loudly, because the thought is already gone.
			toast.error(cause instanceof Error ? cause.message : 'Could not capture that.');
		} finally {
			saving = false;
		}
	}
</script>

<Sheet bind:open>
	<SheetContent side="bottom" class="mx-auto max-w-xl">
		<SheetHeader>
			<SheetTitle>Quick capture</SheetTitle>
			<SheetDescription>Straight into your vault. File it later.</SheetDescription>
		</SheetHeader>

		<div class="flex flex-col gap-4 px-4 pb-6">
			<div class="flex gap-2" role="tablist" aria-label="What to capture">
				<Button
					role="tab"
					aria-selected={mode === 'note'}
					variant={mode === 'note' ? 'default' : 'outline'}
					size="sm"
					class="flex-1 gap-1.5"
					onclick={() => (mode = 'note')}><NotebookPen class="size-3.5" />Note</Button
				>

				<Button
					role="tab"
					aria-selected={mode === 'link'}
					variant={mode === 'link' ? 'default' : 'outline'}
					size="sm"
					class="flex-1 gap-1.5"
					onclick={() => (mode = 'link')}><LinkIcon class="size-3.5" />Link</Button
				>
			</div>

			{#if mode === 'note'}
				<textarea
					bind:value={noteText}
					rows="5"
					placeholder="What's worth remembering?"
					aria-label="Note"
					class="border-border/80 bg-card/40 focus-visible:ring-ring w-full resize-none rounded-2xl border px-4 py-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
				></textarea>
			{:else}
				<Input
					bind:value={linkUrl}
					type="url"
					inputmode="url"
					placeholder="https://…"
					aria-label="Link"
				/>
			{/if}

			<Button class="w-full" size="lg" disabled={!canSave || saving} onclick={save}>
				{saving ? 'Saving…' : 'Capture'}
			</Button>

			<!--
				Files hand off rather than being reimplemented: /import already does
				resumable chunked upload with progress, and a second upload path
				would drift from it.
			-->
			<Button
				variant="ghost"
				size="sm"
				class="gap-1.5"
				href={resolve('import')}
				onclick={() => (open = false)}><FileUp class="size-3.5" />Files and photos →</Button
			>
		</div>
	</SheetContent>
</Sheet>
