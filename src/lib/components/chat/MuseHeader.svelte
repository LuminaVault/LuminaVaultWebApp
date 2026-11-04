<script lang="ts">
	/**
	 * The Muse chat header — the same shape on all four apps (see the Muse chat
	 * contract): a 56px bar with the conversation list on the left and "New
	 * chat" on the right, and Hermie at 110px centred over the top of the
	 * transcript with a name/status pill under him.
	 *
	 * It overlays the thread rather than sitting above it, so the transcript
	 * scrolls underneath. The scrim is what keeps text from colliding with the
	 * avatar; it is a plain gradient, not a blur, because the contract makes the
	 * gradient the required path and blur the optional one.
	 *
	 * `state` and `status` come from `muse-state.ts` by way of the chat view
	 * model's `muse`. This component only draws them: there is no "working"
	 * mascot art, so working is the idle art with a ring around it — a
	 * spinning arc, or a still stroke when the user prefers reduced motion.
	 */
	import HermieMascot from '#lib/components/onboarding/HermieMascot.svelte';
	import ChatTabStrip from '#lib/components/chat/ChatTabStrip.svelte';
	import { MUSE_COPY, museMascotState, type MuseState } from '#lib/chat/muse-state.js';
	import { Menu, Plus } from '@lucide/svelte';
	import { unreadBadgeText, unreadLabel } from '#lib/chat/unread.js';
	import { chatUnread } from '#lib/shell/status.svelte.js';

	let {
		name = 'Hermie',
		status = MUSE_COPY.ready,
		state = 'idle',
		onOpenConversations,
		onNewChat
	}: {
		name?: string;
		status?: string;
		state?: MuseState;
		onOpenConversations?: () => void;
		onNewChat: () => void;
	} = $props();

	// On a phone the list is behind this button, so it carries the badge the
	// sidebar entry would otherwise show.
	const unread = $derived(chatUnread.total);
</script>

<header
	class="muse-header pointer-events-none absolute inset-x-0 top-0 z-20 h-[150px]"
	data-muse-state={state}
>
	<!-- The shell's title bar is hidden on chat routes, and with it the page's
	     only h1. The route keeps one for assistive tech; the avatar and pill
	     are what a sighted user reads instead. -->
	<h1 class="sr-only">Chat</h1>
	<div class="muse-header__scrim absolute inset-x-0 top-0 h-[120px]" aria-hidden="true"></div>

	<div class="relative flex h-14 items-center justify-between gap-2 px-3 md:px-5">
		<div class="flex min-w-0 max-w-[calc(50%-64px)] items-center gap-2">
			<!--
				The list lives in the sidebar from `md` up; the button keeps its
				slot there so the bar stays symmetrical around the avatar.
			-->
			<button
				type="button"
				class="bg-muse-pill text-muse-text pointer-events-auto relative grid size-10 shrink-0 place-items-center rounded-full transition-opacity hover:opacity-80 md:invisible"
				aria-label={unread > 0
					? `Open conversations, ${unreadLabel(unread)}`
					: 'Open conversations'}
				onclick={() => onOpenConversations?.()}
			>
				<Menu class="size-[18px]" aria-hidden="true" />
				{#if unread > 0}
					<span
						class="bg-muse-user-bubble text-muse-user-text absolute -top-0.5 -right-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] leading-none font-semibold tabular-nums"
						data-testid="unread-badge"
						aria-hidden="true">{unreadBadgeText(unread)}</span
					>
				{/if}
			</button>
			<div class="pointer-events-auto hidden min-w-0 md:block">
				<ChatTabStrip />
			</div>
		</div>

		<button
			type="button"
			class="bg-muse-pill text-muse-text pointer-events-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-opacity hover:opacity-80"
			onclick={onNewChat}
		>
			<Plus class="size-4" aria-hidden="true" />
			New chat
		</button>
	</div>

	<div class="absolute top-1 left-1/2 flex -translate-x-1/2 flex-col items-center">
		<div class="relative grid size-[110px] place-items-center">
			{#if state === 'working'}
				<span class="muse-header__ring" data-testid="muse-ring" aria-hidden="true"></span>
			{/if}
			<HermieMascot
				state={museMascotState(state)}
				crop="head"
				class="size-[110px] object-contain"
			/>
		</div>
		<!-- The status line is the live region, read whole: "Hermie is
		     thinking" rather than a bare "is thinking". It changes per phase,
		     never per token, so a screen reader is not flooded. -->
		<div
			class="bg-muse-pill -mt-3 flex flex-col items-center rounded-full px-4 py-1 text-center backdrop-blur-sm"
			role="status"
			aria-live="polite"
			aria-atomic="true"
		>
			<span class="text-muse-text text-[15px] leading-5 font-semibold">{name}</span>
			<span class="text-muse-text-secondary text-[13px] leading-4">{status}</span>
		</div>
	</div>
</header>

<style>
	/*
	 * The working ring. Outside the no-preference query it is a still stroke:
	 * that is the reduced-motion rendering, and — as in `HermieMascot` — the
	 * safe default for a user agent that matches neither preference. The
	 * motion only exists inside the query, so nothing can revive it for a
	 * user who asked for stillness.
	 */
	.muse-header__ring {
		--muse-ring: var(--lv-secondary);
		position: absolute;
		/* Tight enough that the spinning arc, 2px outside this box, still
		   clears the top of the header. */
		inset: -2px;
		border-radius: 9999px;
		border: 2px solid var(--muse-ring);
	}

	@media (prefers-reduced-motion: no-preference) {
		.muse-header__ring {
			border-color: color-mix(in srgb, var(--muse-ring) 30%, transparent);
		}

		/* A quarter-turn arc, spun with `transform` so it stays on the
		   compositor. The mask cuts the conic fill down to the border's width. */
		.muse-header__ring::after {
			content: '';
			position: absolute;
			inset: -2px;
			border-radius: inherit;
			background: conic-gradient(from 0deg, transparent 0 62%, var(--muse-ring) 100%);
			mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px));
			animation: muse-ring-spin 1.1s linear infinite;
		}
	}

	@keyframes muse-ring-spin {
		to {
			transform: rotate(1turn);
		}
	}

	.muse-header__scrim {
		background: linear-gradient(
			180deg,
			var(--muse-canvas) 0%,
			color-mix(in srgb, var(--muse-canvas) 85%, transparent) 55%,
			transparent 100%
		);
	}
</style>
