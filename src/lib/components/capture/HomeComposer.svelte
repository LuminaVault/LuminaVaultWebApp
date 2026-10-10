<script lang="ts">
	/**
	 * The first thing you see, and the thing the product is for: one field that
	 * takes whatever you have.
	 *
	 * One field rather than a mode picker. Paste a link and it becomes a link;
	 * type a thought and it becomes a note. The only controls are for inputs a
	 * text field genuinely cannot take — a microphone and a file.
	 *
	 * This is an additional entry point, not a replacement for the capture
	 * sheet in the app shell. The sheet still handles capture from every other
	 * page and the batch/file cases.
	 *
	 * The Space picker only appears once the user has a Space. Without it a
	 * capture from Home could only ever land in the inbox, while iOS files
	 * the same capture wherever the user chose.
	 */
	import {
		CAPTURE_FILE_EXTENSIONS,
		captureFile,
		captureNote,
		captureSafariLink,
		detectSoleUrl,
		placeholderPath,
		type SavedCapture
	} from '#lib/capture/capture.js';
	import VoiceInputButton from '#lib/components/chat/VoiceInputButton.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { session } from '#lib/stores/session.svelte.js';
	import type { components } from '#lib/types/generated/api.js';
	import { Link, Paperclip, X } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	type SpaceDTO = components['schemas']['SpaceDTO'];

	let {
		onSaved,
		spaceID = null
	}: {
		onSaved?: (saved: SavedCapture) => void;
		spaceID?: string | null;
	} = $props();

	// Seeded once from the prop; after that the picker owns it.
	// svelte-ignore state_referenced_locally
	let selectedSpaceID = $state(spaceID ?? '');
	let spaces = $state<SpaceDTO[]>([]);

	onMount(async () => {
		try {
			spaces = (await session.api.request<{ spaces: SpaceDTO[] }>('/v1/spaces')).spaces;
		} catch {
			// No picker is better than a broken one; captures go to the inbox.
			spaces = [];
		}
	});

	let text = $state('');
	let attachment = $state<File | null>(null);
	let saving = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);

	const detectedUrl = $derived(detectSoleUrl(text));
	const canSave = $derived(!saving && (text.trim().length > 0 || attachment !== null));

	const accept = CAPTURE_FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',');

	/** The host is all we can honestly show before the server has fetched the page. */
	function hostOf(url: string): string {
		try {
			return new URL(url).hostname.replace(/^www\./, '');
		} catch {
			return url;
		}
	}

	function pickFile() {
		fileInput?.click();
	}

	function onFileChosen(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		attachment = input.files?.[0] ?? null;
		// Reset so choosing the same file twice in a row still fires a change.
		input.value = '';
	}

	function firstLine(value: string): string {
		return value.trim().split('\n', 1)[0] ?? '';
	}

	async function save() {
		if (!canSave) return;
		saving = true;
		try {
			if (attachment) {
				const file = attachment;
				const saved = await captureFile(file, selectedSpaceID || null);
				onSaved?.({
					// An ingested file's path is the server's to choose, so the
					// row is a placeholder until the listing catches up.
					path: saved.path ?? placeholderPath(),
					kind: 'file',
					title: file.name,
					enriching: saved.enriched
				});
				attachment = null;
				toast.success(
					saved.enriched ? 'Saved. Reading it now so you can search it.' : 'Saved to your vault.'
				);
			} else if (detectedUrl) {
				const { path } = await captureSafariLink(detectedUrl, null, selectedSpaceID || null);
				onSaved?.({ path, kind: 'link', title: hostOf(detectedUrl), enriching: true });
				text = '';
				toast.success('Link saved. Fetching the page…');
			} else {
				const body = text;
				const { path } = await captureNote(body, selectedSpaceID || null);
				onSaved?.({ path, kind: 'note', title: firstLine(body), enriching: false });
				text = '';
				toast.success('Saved to your vault.');
			}
		} catch (cause) {
			// The text stays in the box on failure. Losing what someone just
			// typed is worse than making them press the button again.
			toast.error(cause instanceof Error ? cause.message : 'Could not save that.');
		} finally {
			saving = false;
		}
	}

	function onKeydown(event: KeyboardEvent) {
		// Enter saves, Shift+Enter is a newline — the same contract as the chat
		// composer, so the muscle memory carries across the app.
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			void save();
		}
	}
</script>

<!-- `data-guide` is the guided-start spotlight's anchor (docs/guided-start.md,
     step `save_memory`). The name is shared with iOS. -->
<section class="lv-glass-card rounded-2xl p-3 sm:p-4" aria-label="Capture" data-guide="composer">
	<label class="sr-only" for="home-composer">What do you want to remember?</label>
	<textarea
		id="home-composer"
		bind:value={text}
		onkeydown={onKeydown}
		disabled={saving}
		rows={2}
		placeholder="What do you want to remember?"
		class="lv-composer-field text-foreground placeholder:text-muted-foreground w-full resize-none px-3 py-2.5 text-base outline-none sm:text-lg"
	></textarea>

	{#if detectedUrl}
		<!-- The page has not been fetched yet, so the host is the only honest
		     thing to show. The real title arrives with enrichment. -->
		<div
			class="border-border/60 bg-background/40 mt-2 flex items-center gap-2 rounded-xl border px-3 py-2"
		>
			<Link class="text-primary size-4 shrink-0" aria-hidden="true" />
			<div class="min-w-0">
				<p class="truncate text-sm font-medium">{hostOf(detectedUrl)}</p>
				<p class="text-muted-foreground truncate text-xs">Saved as a link</p>
			</div>
		</div>
	{/if}

	{#if attachment}
		<div
			class="border-border/60 bg-background/40 mt-2 flex items-center gap-2 rounded-xl border px-3 py-2"
		>
			<Paperclip class="text-primary size-4 shrink-0" aria-hidden="true" />
			<p class="min-w-0 flex-1 truncate text-sm">{attachment.name}</p>
			<Button
				variant="ghost"
				size="sm"
				onclick={() => (attachment = null)}
				aria-label="Remove attachment"
			>
				<X class="size-4" />
			</Button>
		</div>
	{/if}

	<div class="mt-2 flex items-center gap-1">
		<input
			bind:this={fileInput}
			type="file"
			{accept}
			class="hidden"
			onchange={onFileChosen}
			tabindex="-1"
			aria-hidden="true"
		/>
		<Button
			variant="ghost"
			size="sm"
			onclick={pickFile}
			disabled={saving}
			aria-label="Attach a photo or file"
		>
			<Paperclip class="size-4" />
		</Button>
		<VoiceInputButton
			disabled={saving}
			onTranscript={(transcript) => (text = text ? `${text} ${transcript}` : transcript)}
		/>

		{#if spaces.length > 0}
			<label class="sr-only" for="home-composer-space">Save to Space</label>
			<select
				id="home-composer-space"
				bind:value={selectedSpaceID}
				disabled={saving}
				class="border-input bg-background text-muted-foreground ml-1 max-w-40 truncate rounded-lg border px-2 py-1 text-sm"
			>
				<option value="">Inbox</option>
				{#each spaces as space (space.id)}
					<option value={space.id}>{space.name}</option>
				{/each}
			</select>
		{/if}

		<div class="flex-1"></div>

		<Button
			onclick={save}
			disabled={!canSave}
			class={canSave ? 'lv-composer-send-pulse' : undefined}
		>
			{saving ? 'Saving…' : 'Save'}
		</Button>
	</div>
</section>
