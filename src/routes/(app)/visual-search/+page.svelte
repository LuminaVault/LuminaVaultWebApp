<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { formatDateTime } from '#lib/parity/format.js';
	import {
		ACCEPTED_IMAGE_TYPES,
		rejectImage,
		searchByImage,
		type VisionSearchHit
	} from '#lib/vision/search.js';
	import { toast } from 'svelte-sonner';
	import { ImageUp } from '@lucide/svelte';

	let input = $state<HTMLInputElement | null>(null);
	let preview = $state<string | null>(null);
	let fileName = $state('');
	let searching = $state(false);
	let hits = $state<VisionSearchHit[] | null>(null);
	let error = $state<string | null>(null);

	function choose(file: File | null | undefined) {
		const rejection = rejectImage(file);
		if (rejection || !file) {
			toast.error(rejection?.message ?? 'Choose an image to search with.');
			return;
		}

		// Revoke the previous preview before replacing it; an object URL that is
		// never revoked keeps the whole image in memory for the life of the page,
		// and this screen invites picking one after another.
		if (preview) URL.revokeObjectURL(preview);
		preview = URL.createObjectURL(file);
		fileName = file.name;
		hits = null;
		error = null;
		void run(file);
	}

	async function run(file: File) {
		searching = true;
		error = null;
		try {
			const response = await searchByImage(file);
			hits = response.hits;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'That search did not finish.';
		} finally {
			searching = false;
		}
	}

	$effect(() => {
		// Last one out releases the preview.
		return () => {
			if (preview) URL.revokeObjectURL(preview);
		};
	});
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
	<PageHeader
		title="Visual search"
		description="Find what you saved by showing Lumina a picture of it."
	/>

	<div class="border-border/80 bg-card/40 flex flex-col gap-4 rounded-2xl border p-5">
		<input
			bind:this={input}
			type="file"
			accept={ACCEPTED_IMAGE_TYPES.join(',')}
			class="sr-only"
			aria-label="Image to search with"
			onchange={(event) => choose(event.currentTarget.files?.[0])}
		/>

		<div class="flex flex-wrap items-center gap-3">
			<Button class="gap-1.5" onclick={() => input?.click()} disabled={searching}>
				<ImageUp class="size-3.5" />
				{searching ? 'Searching…' : 'Choose an image'}
			</Button>
			{#if fileName}
				<span class="text-muted-foreground truncate text-sm">{fileName}</span>
			{/if}
		</div>

		{#if preview}
			<img
				src={preview}
				alt="What you are searching with"
				class="border-border/60 max-h-64 w-auto self-start rounded-xl border object-contain"
			/>
		{/if}

		<p class="text-muted-foreground text-sm">
			<!--
				Said plainly because it is the surprising part: nothing reads the
				text in the picture. The image is compared directly against the
				same vectors your memories are stored with.
			-->
			The picture is matched against your memories directly — no text is read out of it, so a photo of
			a whiteboard finds what it resembles, not what it says.
		</p>
	</div>

	{#if searching || error || hits !== null}
		<StatePanel
			loading={searching}
			{error}
			empty={hits !== null && hits.length === 0}
			emptyTitle="Nothing close enough"
			emptyDescription="No memory resembled that image. Try a different one, or capture this first."
		>
			<ul class="flex flex-col gap-2">
				{#each hits ?? [] as hit (hit.id)}
					<li class="border-border/80 bg-card/40 flex flex-col gap-1 rounded-2xl border px-4 py-3">
						<p class="text-sm leading-relaxed">{hit.content}</p>
						<p class="text-muted-foreground text-xs">
							<!--
								Distance is surfaced because an image search has no lexical
								anchor to sanity-check against: without it, a set of loosely
								related memories looks exactly like a good one.
							-->
							distance {hit.distance.toFixed(3)}{#if hit.createdAt}
								· {formatDateTime(hit.createdAt)}{/if}
						</p>
					</li>
				{/each}
			</ul>
		</StatePanel>
	{:else}
		<p class="text-muted-foreground text-sm">
			Looking for something you wrote instead?

			<a class="underline hover:text-foreground" href={resolve('memories')}>Search your memories</a>

			.
		</p>
	{/if}
</div>
