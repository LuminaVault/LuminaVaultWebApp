<script lang="ts">
	import LogoMark from '#lib/components/brand/LogoMark.svelte';
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import { goto, refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import AppCommandHeader from '#lib/components/shell/AppCommandHeader.svelte';
	import FeedbackDialog from '#lib/components/shell/FeedbackDialog.svelte';
	import MobileDock from '#lib/components/shell/MobileDock.svelte';
	import StatusBar from '#lib/components/shell/StatusBar.svelte';
	import UnreadBadge from '#lib/components/shell/UnreadBadge.svelte';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import { conversationsListVm } from '#lib/chat/conversations-list.svelte.js';
	import { chatUnread } from '#lib/shell/status.svelte.js';
	import CaptureSheet from '#lib/components/capture/CaptureSheet.svelte';
	import { MessageCircleHeart, Plus } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { ScrollArea } from '#lib/components/ui/scroll-area/index.js';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { ensureSessionBootstrapped } from '#lib/auth/session-init.js';
	import { navIsActive, routeTitle, visibleNavGroups } from '#lib/navigation/sections.js';
	import { communityStatus, navFeatureOn } from '#lib/community/community.svelte.js';
	import CommandPalette from '#lib/components/command/CommandPalette.svelte';
	import { pageChrome } from '#lib/navigation/page-chrome.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { teamsStore } from '#lib/teams/teams.svelte.js';
	import { flyUp } from '#lib/motion.js';
	import { guidedStart } from '#lib/onboarding/guided-start.svelte.js';
	import { GUIDED_START_TOTAL_STEPS, guidedStepIndex } from '#lib/onboarding/guided-start-steps.js';
	import { isGuideTargetOnRoute } from '#lib/onboarding/guide-routes.js';

	let { children } = $props();

	/**
	 * The guided-start spotlight is mounted here, once, rather than on Home.
	 *
	 * Step 3 ("Ask about it") sends the user to `/chat`, which unmounts Home
	 * along with anything Home was rendering. A layer that lived down there
	 * would take itself off screen during the navigation it exists to cause.
	 * The `(app)` layout is the closest thing that survives it.
	 */
	// Derived, not captured: the store is per vault, because the onboarding
	// endpoint is scoped by `X-Vault-ID`. Switching vaults hands back a new one
	// with nothing open, which is the only honest reading of a switch — see
	// `guidedStart()`.
	const guided = $derived(guidedStart(session.api, session.activeVaultId));

	/**
	 * The open step, but only on the page that teaches it.
	 *
	 * Surviving a navigation is what this mount is for; following the user
	 * through every navigation is not. `GuidedStepLayer` stops hunting for its
	 * target after five seconds and then sits there bubble-only, so an
	 * unscoped layer would trail a user who stepped out to Settings until the
	 * step timed out five minutes later. Leaving is not a skip — the step stays
	 * open and keeps polling, and coming back puts the spotlight straight back.
	 */
	const stepHere = $derived.by(() => {
		const step = guided.activeStep;
		return step && isGuideTargetOnRoute(step.target, page.url.pathname) ? step : null;
	});

	/**
	 * Loaded the first time a step is actually shown. The overlay is ~2.5 KB of
	 * measuring and positioning that most sessions never see, and every
	 * authenticated page pays for this node.
	 */
	type StepLayerComponent =
		typeof import('#lib/components/onboarding/GuidedStepLayer.svelte').default;
	let StepLayer = $state<StepLayerComponent | null>(null);

	$effect(() => {
		if (!stepHere || StepLayer) return;
		void import('#lib/components/onboarding/GuidedStepLayer.svelte').then((module) => {
			StepLayer = module.default;
		});
	});

	// Capture is reachable from every screen but chat, the way the iOS button
	// is — the whole point is not having to navigate somewhere first. Chat has
	// no shell header, and the phone button would cover its composer.
	let captureOpen = $state(false);
	let feedbackOpen = $state(false);

	let ready = $state(false);

	// The shell owns the page title. It comes from the same `navGroups` the
	// sidebar renders, so the header and the nav can never disagree; a page
	// whose name is data (a space, a run, a plugin) overrides it via
	// `setPageTitle`.
	const shellTitle = $derived(pageChrome.title ?? routeTitle(page.url.pathname));

	// Entries behind a server switch (the Community board) stay hidden until
	// `/v1/community/me` says the switch is on.
	const sidebarGroups = $derived(visibleNavGroups(navFeatureOn));

	const isChatRoute = $derived(navIsActive('chat', page.url.pathname));

	/**
	 * The Chat badge: proactive messages Hermie posted since this browser last
	 * opened his thread. The inbox is the only thing polled; `chatUnread` fetches
	 * the thread itself only when its row moved. Chat routes already keep the
	 * inbox fresh from their own layout, so this poller stands down there
	 * rather than doubling the requests.
	 */
	$effect(() => {
		const items = conversationsListVm.items;
		untrack(() => void chatUnread.refresh(items, (id) => conversationsListVm.threadMessages(id)));
	});

	// Counts belong to the vault they were read in.
	$effect(() => {
		void session.activeVaultId;
		untrack(() => chatUnread.clear());
	});

	let inboxPoll: ReturnType<typeof startRevalidation> | null = null;
	$effect(() => {
		if (!ready || isChatRoute) return;
		const handle = startRevalidation(() => conversationsListVm.load({ silent: true }), {
			intervalMs: 60_000,
			minGapMs: 15_000
		});
		inboxPoll = handle;
		void handle.refreshNow();
		return () => {
			handle.stop();
			inboxPoll = null;
		};
	});

	// Moving between pages is a cheap moment to look again; the 15s gap above
	// keeps a burst of clicks to one request.
	$effect(() => {
		void page.url.pathname;
		untrack(() => void inboxPoll?.refreshNow());
	});

	onMount(() => {
		const onFocus = () => {
			void session.refreshCurrentUserIfNeeded();
			void teamsStore.load();
		};

		void (async () => {
			await ensureSessionBootstrapped();

			if (!session.isAuthenticated) {
				await goto(resolve(`login${redirectQuery(page.url.pathname + page.url.search)}`));
				return;
			}

			if (!session.vaultInitialized) {
				await goto(resolve('vault/create'));
				return;
			}

			void session.refreshCurrentUserIfNeeded();
			void communityStatus.load();
			// Decides whether the vault switcher and Teams are shown.
			void teamsStore.load();
			window.addEventListener('focus', onFocus);
			ready = true;
		})();

		return () => window.removeEventListener('focus', onFocus);
	});

	async function logout() {
		await session.signOut();
		await goto(resolve('login'));
	}

	let paletteOpen = $state(false);

	/**
	 * Cmd+K, or Ctrl+K away from a Mac. Both are the convention, and honouring
	 * only one strands half the users.
	 *
	 * Ignored while typing: a palette that hijacks the key inside a composer
	 * would eat the keystroke someone meant for their message. The exception is
	 * Escape, which the palette handles itself once open.
	 */
	function onWindowKeydown(event: KeyboardEvent) {
		if (event.key !== 'k' || !(event.metaKey || event.ctrlKey)) return;
		const target = event.target as HTMLElement | null;
		const typing =
			target?.tagName === 'INPUT' ||
			target?.tagName === 'TEXTAREA' ||
			target?.isContentEditable === true;
		if (typing && !paletteOpen) return;
		event.preventDefault();
		paletteOpen = !paletteOpen;
	}
</script>

{#if ready}
	<div class="lv-aurora-bg flex min-h-dvh">
		<aside
			class="hidden w-64 shrink-0 flex-col border-r border-border bg-black/20 backdrop-blur-md md:flex"
		>
			<div class="flex items-center gap-3 border-b border-border px-4 py-5">
				<LogoMark class="size-10" />
				<div>
					<p class="lv-display text-sm font-semibold tracking-wide text-primary">LuminaVault</p>
					<p class="truncate text-xs text-muted-foreground">{session.email ?? 'Signed in'}</p>
				</div>
			</div>

			<ScrollArea class="flex-1 px-2 py-3">
				{#if teamsStore.vaults.length > 1}
					<label class="mb-3 block px-2 text-xs text-muted-foreground" for="active-vault">
						Active vault
					</label>
					<select
						id="active-vault"
						class="mb-4 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
						value={teamsStore.activeVault?.id}
						onchange={async (event) => {
							teamsStore.selectVault(event.currentTarget.value);
							await refreshAll();
						}}
					>
						{#each teamsStore.vaults as vault (vault.id)}
							<option value={vault.id}>{vault.name}{vault.isPersonal ? '' : ' (team)'}</option>
						{/each}
					</select>
				{/if}
				<nav class="flex flex-col gap-5" aria-label="Sections">
					{#each sidebarGroups as section (section.group)}
						<div class="flex flex-col gap-0.5">
							<p class="text-muted-foreground text-xs font-medium mb-1.5 px-3" data-nav-group>
								{section.group}
							</p>
							{#each section.items as item (item.href)}
								{@const active = navIsActive(item.href, page.url.pathname)}
								<a
									href={resolveRoute(item.href)}
									aria-current={active ? 'page' : undefined}
									class="flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-colors hover:bg-muted/60 {active
										? 'bg-muted font-medium text-primary'
										: 'text-muted-foreground hover:text-foreground'}"
								>
									<item.icon class="size-4 shrink-0" aria-hidden="true" />
									{item.label}
									{#if item.href === 'chat'}
										<UnreadBadge count={chatUnread.total} class="ml-auto" />
									{/if}
								</a>
							{/each}
						</div>
					{/each}
				</nav>
			</ScrollArea>
			<div class="border-t border-border p-2">
				<button
					type="button"
					class="flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
					aria-haspopup="dialog"
					onclick={() => (feedbackOpen = true)}
				>
					<MessageCircleHeart class="size-4 shrink-0" aria-hidden="true" />
					Send feedback
				</button>
			</div>
		</aside>

		<div class="flex min-w-0 flex-1 flex-col">
			<!-- Chat routes bring their own Muse header (avatar, status, New chat);
			     the shell's title bar above it would be a second header. -->
			{#if !isChatRoute}
				<header
					class="lv-glass-card mx-3 mt-3 flex items-center justify-between border-b-0 border-border px-4 py-3 md:mx-0 md:mt-0 md:rounded-none md:border-b md:bg-black/10 md:shadow-none"
				>
					<AppCommandHeader title={shellTitle} />
					<div class="flex items-center gap-1">
						<Button
							variant="outline"
							size="sm"
							class="hidden gap-1.5 md:inline-flex"
							onclick={() => (captureOpen = true)}><Plus class="size-3.5" />Capture</Button
						>

						<Button variant="ghost" size="sm" onclick={logout}>Sign out</Button>
					</div>
				</header>
			{/if}

			<main
				class="flex min-h-0 flex-1 flex-col {isChatRoute
					? 'p-0'
					: 'p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-6'}"
			>
				<!-- Page view models fetch per active vault on mount, so switching
				     vaults has to remount the route subtree. Keying on the vault id
				     buys exactly what the old window.location.reload() did, without
				     throwing away the app shell and re-running the session
				     bootstrap. `refreshAll` above covers any load functions. -->
				{#key session.activeVaultId}
					<div class="flex min-h-0 flex-1 flex-col" transition:flyUp={{ y: 10, duration: 220 }}>
						{@render children()}
					</div>
				{/key}
			</main>
		</div>

		<!-- Not on chat, where it would sit on top of the composer's Send button. -->
		{#if !isChatRoute}
			<button
				type="button"
				onclick={() => (captureOpen = true)}
				aria-label="Quick capture"
				class="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95 md:hidden"
			>
				<Plus class="size-6" />
			</button>
		{/if}

		<MobileDock onFeedback={() => (feedbackOpen = true)} />
	</div>
{:else}
	<!-- `data-app-loading`: `app.html` covers this screen when the app cannot start. -->
	<div class="lv-aurora-bg flex min-h-dvh items-center justify-center" data-app-loading>
		<p class="text-sm text-muted-foreground">Loading…</p>
	</div>
{/if}

<CaptureSheet bind:open={captureOpen} />

<FeedbackDialog bind:open={feedbackOpen} />

<StatusBar />

<!--
	Outside `{#if ready}` and outside the `{#key session.activeVaultId}` subtree
	on purpose: a step that is open when the route changes — which is exactly
	what step 3 does — must not be torn down by the navigation. `stepHere` is
	the other half of that: it survives navigation, it does not follow it.
-->
{#if stepHere && StepLayer}
	<StepLayer
		target={stepHere.target}
		stepId={stepHere.id}
		line={stepHere.hermieLine}
		stepLabel="Step {guidedStepIndex(stepHere.id) + 1} of {GUIDED_START_TOTAL_STEPS}"
		onskip={() => guided.skip()}
	/>
{/if}

<svelte:window onkeydown={onWindowKeydown} />

<CommandPalette bind:open={paletteOpen} />
