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
	 * Stage A renders a fixed state. `state` and `status` are props so the
	 * state wiring can drive them without touching this markup.
	 */
	import HermieMascot from '$lib/components/onboarding/HermieMascot.svelte';
	import ChatTabStrip from '$lib/components/chat/ChatTabStrip.svelte';
	import type { HermieState } from '$lib/onboarding/hermie-state';
	import { Menu, Plus } from '@lucide/svelte';

	let {
		name = 'Hermie',
		status = 'Ready',
		state = 'idle',
		onOpenConversations,
		onNewChat
	}: {
		name?: string;
		status?: string;
		state?: HermieState;
		onOpenConversations?: () => void;
		onNewChat: () => void;
	} = $props();
</script>

<header class="muse-header pointer-events-none absolute inset-x-0 top-0 z-20 h-[150px]">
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
				class="bg-muse-pill text-muse-text pointer-events-auto grid size-10 shrink-0 place-items-center rounded-full transition-opacity hover:opacity-80 md:invisible"
				aria-label="Open conversations"
				onclick={() => onOpenConversations?.()}
			>
				<Menu class="size-[18px]" aria-hidden="true" />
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
		<div class="grid size-[110px] place-items-center">
			<HermieMascot {state} class="size-[110px] object-contain" />
		</div>
		<div
			class="bg-muse-pill -mt-3 flex flex-col items-center rounded-full px-4 py-1 text-center backdrop-blur-sm"
			role="status"
			aria-live="polite"
		>
			<span class="text-muse-text text-[15px] leading-5 font-semibold">{name}</span>
			<span class="text-muse-text-secondary text-[13px] leading-4">{status}</span>
		</div>
	</div>
</header>

<style>
	.muse-header__scrim {
		background: linear-gradient(
			180deg,
			var(--muse-canvas) 0%,
			color-mix(in srgb, var(--muse-canvas) 85%, transparent) 55%,
			transparent 100%
		);
	}
</style>
