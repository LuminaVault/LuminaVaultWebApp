<script lang="ts">
	/**
	 * Home is capture.
	 *
	 * This used to be a KPI command center, which meant the first thing a new
	 * user saw was a report about a vault they had not filled yet. The vault is
	 * the product; putting something in it is the thing to make effortless, so
	 * the composer gets the first screen and the dashboard moved to
	 * `/dashboard`.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { startRevalidation } from '$lib/api/revalidate';
	import { isPlaceholderPath, type SavedCapture } from '$lib/capture/capture';
	import HomeComposer from '$lib/components/capture/HomeComposer.svelte';
	import RecentSavesFeed from '$lib/components/capture/RecentSavesFeed.svelte';
	import { setPageTitle } from '$lib/navigation/page-chrome.svelte';
	import { session } from '$lib/stores/session.svelte';
	import { createVaultFeed } from '$lib/vault/vault-feed.svelte';
	import { ArrowRight } from '@lucide/svelte';

	const displayName = $derived(session.email?.split('@')[0] || 'there');
	setPageTitle(() => `Hey ${displayName}`);

	// No `space` filter: this is everything, newest first, which is what makes
	// it a record of what you have been saving rather than a folder listing.
	const feed = createVaultFeed({ limit: 30, api: session.api });

	onMount(() => {
		void feed.load();
		// A delete sits in an undo window before it is sent. Leaving the page
		// would otherwise kill the timer and quietly resurrect the row.
		return () => void feed.flushRemovals();
	});

	/** Picks up what the phone captured while this tab sat open. */
	$effect(() => startRevalidation(() => feed.load({ silent: true })).stop);

	function onSaved(saved: SavedCapture) {
		// The path is already real — notes and files compute it locally, and a
		// link gets it back on the 202 — so this row is reconciled against the
		// server's by identity rather than replaced by guesswork.
		feed.prepend({
			id: saved.path,
			path: saved.path,
			contentType: saved.kind === 'file' ? 'application/octet-stream' : 'text/markdown',
			sizeBytes: 0,
			createdAt: new Date().toISOString(),
			metadata: { title: saved.title },
			pendingLabel: saved.enriching ? 'Fetching the page…' : 'Just saved'
		});
		if (saved.enriching) feed.markEnriching(saved.path);

		// The server has the row before its listing does; a short re-ask turns
		// the placeholder into the real thing without waiting for the poll.
		setTimeout(async () => {
			await feed.load({ silent: true });
			// A placeholder cannot be reconciled by path — only the server knows
			// where an ingested file landed — so it is dropped once the refetch
			// that should contain it has happened.
			if (isPlaceholderPath(saved.path)) feed.discard(saved.path);
		}, 1_500);
	}
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col gap-5">
	<HomeComposer {onSaved} />

	<section class="flex flex-col gap-3">
		<div class="flex items-baseline justify-between gap-3">
			<h2 class="lv-kicker">Recently saved</h2>
			<!-- The dashboard is one click from where it used to live, so the
			     demotion is discoverable without opening the nav. -->
			<a
				href={resolve('/dashboard')}
				class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs transition-colors"
			>
				Dashboard
				<ArrowRight class="size-3" aria-hidden="true" />
			</a>
		</div>

		<RecentSavesFeed {feed} />
	</section>
</div>
