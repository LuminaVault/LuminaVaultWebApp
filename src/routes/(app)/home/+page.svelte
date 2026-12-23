<script lang="ts">
	/**
	 * Home is capture.
	 *
	 * This used to be a KPI command center, which meant the first thing a new
	 * user saw was a report about a vault they had not filled yet. The vault is
	 * the product; putting something in it is the thing to make effortless, so
	 * the composer gets the first screen and the dashboard moved to
	 * `/dashboard`.
	 *
	 * The glance strip under the composer is the one concession: three numbers
	 * and at most one thing to do, so Home can answer "am I keeping up?"
	 * without becoming the report again. It has to stay that small — anything
	 * added to it pushes the composer up the screen.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import { isPlaceholderPath, type SavedCapture } from '#lib/capture/capture.js';
	import HomeComposer from '#lib/components/capture/HomeComposer.svelte';
	import HomeGlanceStrip from '#lib/components/capture/HomeGlanceStrip.svelte';
	import NewsTickerStrip from '#lib/components/capture/NewsTickerStrip.svelte';
	import RecentSavesFeed from '#lib/components/capture/RecentSavesFeed.svelte';
	import { createHomeGlance } from '#lib/home/home-glance.svelte.js';
	import { createNewsTicker } from '#lib/news/news-ticker.svelte.js';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { guidedStart } from '#lib/onboarding/guided-start.svelte.js';
	import type { GuidedStepId } from '#lib/onboarding/guided-start-steps.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { createVaultFeed } from '#lib/vault/vault-feed.svelte.js';

	const displayName = $derived(session.email?.split('@')[0] || 'there');
	setPageTitle(() => `Hey ${displayName}`);

	// No `space` filter: this is everything, newest first, which is what makes
	// it a record of what you have been saving rather than a folder listing.
	const feed = createVaultFeed({ limit: 30, api: session.api });
	const glance = createHomeGlance({ api: session.api });
	// The breaking-news strip of the first-party news-ticker plugin. Hides
	// itself when the plugin is not installed; keeps a snapshot for offline.
	const ticker = createNewsTicker({
		api: session.api,
		storage: typeof localStorage === 'undefined' ? undefined : localStorage
	});
	// App-wide, because the spotlight it drives is mounted on the `(app)`
	// layout and has to outlive this page — step 3 navigates to /chat.
	//
	// Derived rather than captured: the instance is per vault (the onboarding
	// endpoint is scoped by `X-Vault-ID`), so a vault switch hands back a
	// different store, and every read below has to follow it.
	const guided = $derived(guidedStart(session.api, session.activeVaultId));

	/**
	 * The contract's one shared predicate. The Get-started card owns the top of
	 * Home until it is finished, and while it is there the promotional strips
	 * stay away, so a first-time user has exactly one thing to do.
	 *
	 * `celebrating` is in it because `visible` is `loaded && !allDone &&
	 * !dismissed`: the moment the third latch flips the card would otherwise
	 * vanish mid-congratulation and the completion line would never be seen.
	 */
	const cardVisible = $derived(guided.visible || guided.celebrating);

	/**
	 * Loaded only for the accounts that actually see it. `/home` is the first
	 * authenticated page and sits under a hard size budget
	 * (`e2e/bundle-budget.e2e.ts`); a static import would spend most of the
	 * remaining headroom on a card that a returning user never renders.
	 */
	type GuidedStartCardComponent =
		typeof import('#lib/components/home/GuidedStartCard.svelte').default;
	let GuidedStartCard = $state<GuidedStartCardComponent | null>(null);

	$effect(() => {
		if (!cardVisible || GuidedStartCard) return;
		void import('#lib/components/home/GuidedStartCard.svelte').then((module) => {
			GuidedStartCard = module.default;
		});
	});

	/**
	 * "Your week" and "To revisit", lazy for the same budget reason and in one
	 * chunk (`HomeExtras`): a second `import()` slot alone put this node over.
	 * They sit with the news strip behind the card's predicate: until the
	 * first thing is done there is no week to look back on and nothing saved
	 * that could come back.
	 */
	let HomeExtras = $state<typeof import('#lib/components/home/HomeExtras.svelte').default>();
	$effect(() => {
		if (!cardVisible && !HomeExtras)
			void import('#lib/components/home/HomeExtras.svelte').then((m) => (HomeExtras = m.default));
	});

	onMount(() => {
		// Captured, not read again in the teardown below: the store this Home
		// mounted against is the one it is responsible for stopping.
		const store = guided;
		void feed.load();
		void glance.load();
		void ticker.load();
		// One cheap GET. Until it lands the card renders nothing at all, rather
		// than guessing and flashing.
		void store.load();
		const stopTicker = ticker.start();
		// A delete sits in an undo window before it is sent. Leaving the page
		// would otherwise kill the timer and quietly resurrect the row.
		return () => {
			stopTicker();
			void feed.flushRemovals();
			// The store outlives this page — step 3 leaves Home on purpose, and
			// the celebration's clock is what fires `guided_start_completed`.
			// Only a Home with nothing left running stops it.
			if (!store.activeStep && !store.celebrating) store.stop();
		};
	});

	/** Picks up what the phone captured while this tab sat open. */
	$effect(
		() =>
			startRevalidation(async () => {
				await Promise.all([
					feed.load({ silent: true, newest: true }),
					glance.load({ silent: true }),
					// A plain re-read, never a nudge: this fires on a timer and on
					// every window focus, and a nudge spends a tier of the step's
					// backoff schedule each time it is called.
					guided.refresh()
				]);
			}).stop
	);

	/**
	 * Opens a step, and goes where the step is taught. Step 3's target is the
	 * chat composer, which is not on this page — the store keeps the step open
	 * across the navigation and the layout keeps the spotlight on screen.
	 */
	async function startGuidedStep(stepId: GuidedStepId): Promise<void> {
		await guided.startStep(stepId, 'auto');
		if (guided.activeStep?.target === 'chat') await goto(resolve('chat'));
	}

	function onSaved(saved: SavedCapture) {
		// One save, one nudge. A nudge only asks the server sooner whether it
		// has latched anything — it never completes a step, and the server is
		// still the only thing that can. It is deliberately not repeated in the
		// refetch below: `noteLocalAction()` re-arms the poll one tier further
		// down the backoff schedule every time it is called, so a second one a
		// second and a half later would turn "1s, 2s, 4s" into "4s, 8s, 10s"
		// and make the step feel broken.
		void guided.noteLocalAction();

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
			// The glance rides along so "Today" ticks up on the same beat the
			// real row replaces the placeholder, and the guided card with it —
			// as a re-read, for the reason above.
			await Promise.all([
				feed.load({ silent: true, newest: true }),
				glance.load({ silent: true }),
				guided.refresh()
			]);
			// A placeholder cannot be reconciled by path — only the server knows
			// where an ingested file landed — so it is dropped once the refetch
			// that should contain it has happened.
			if (isPlaceholderPath(saved.path)) feed.discard(saved.path);
		}, 1_500);
	}
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col gap-5">
	<HomeComposer {onSaved} />

	{#if cardVisible && GuidedStartCard}
		<GuidedStartCard
			progress={guided.progress}
			activeStepId={guided.activeStep?.id ?? null}
			blockedMessage={guided.blockedMessage}
			celebrating={guided.celebrating}
			saveFailed={guided.saveFailed}
			onstart={(stepId) => void startGuidedStep(stepId)}
			ondismiss={() => void guided.dismiss()}
			onshown={() => guided.noteCardShown()}
		/>
	{/if}

	<HomeGlanceStrip {glance} onsynced={() => void guided.noteLocalAction()} />

	<!-- The same predicate as the card, inverted: while there is a first thing
	     to do, there is nothing else competing with it. -->
	{#if !cardVisible}
		<HomeExtras />
		<NewsTickerStrip {ticker} />
	{/if}

	<section class="flex flex-col gap-3">
		<h2 class="lv-kicker">Recently saved</h2>

		<RecentSavesFeed {feed} />
	</section>
</div>
