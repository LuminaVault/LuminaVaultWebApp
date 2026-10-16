<script lang="ts">
	import { onMount } from 'svelte';
	import { X, Pause, Play } from '@lucide/svelte';
	import { telemetry } from '#lib/telemetry/posthog.js';
	import RecapCard from './RecapCard.svelte';
	import { playableCards, periodName, type PeriodRecap } from './period-recap.js';
	import { RecapPlayer } from './recap-player.svelte.js';
	import { shareRecap } from './share-card.js';

	let { recap, onClose }: { recap: PeriodRecap; onClose: () => void } = $props();

	// The deck is fixed when the story opens; a late themes card only changes
	// what the themes card says, never which cards play.
	// svelte-ignore state_referenced_locally
	const period = recap.period;
	// svelte-ignore state_referenced_locally
	const player = new RecapPlayer(playableCards(recap), {
		onCard: (kind, index) => telemetry.capture('web_recap_card_viewed', { period, kind, index }),
		onFinish: () => telemetry.capture('web_recap_completed', { period })
	});

	let sharing = $state(false);
	let shareError = $state<string | null>(null);
	let dialog: HTMLDivElement | undefined = $state();

	/** A press shorter than this is a tap; longer holds the card. */
	const HOLD_MS = 220;
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let held = false;

	function pressStart() {
		held = false;
		clearTimeout(holdTimer);
		holdTimer = setTimeout(() => {
			held = true;
			player.pause();
		}, HOLD_MS);
	}

	function pressEnd(direction: 'back' | 'forward') {
		clearTimeout(holdTimer);
		if (held) {
			held = false;
			player.resume();
			return;
		}
		if (direction === 'back') player.previous();
		else player.next();
	}

	function pressCancel() {
		clearTimeout(holdTimer);
		if (held) player.resume();
		held = false;
	}

	function onKeydown(event: KeyboardEvent) {
		switch (event.key) {
			case 'ArrowRight':
				event.preventDefault();
				player.next();
				break;
			case 'ArrowLeft':
				event.preventDefault();
				player.previous();
				break;
			case ' ':
				if ((event.target as HTMLElement | null)?.closest('button')) return;
				event.preventDefault();
				player.togglePause();
				break;
			case 'Escape':
				event.preventDefault();
				onClose();
				break;
		}
	}

	async function share() {
		sharing = true;
		shareError = null;
		player.pause();
		try {
			const method = await shareRecap(recap);
			if (method !== 'cancelled') telemetry.capture('web_recap_shared', { period, method });
		} catch (error) {
			shareError = error instanceof Error ? error.message : 'Could not share the image.';
		} finally {
			sharing = false;
		}
	}

	onMount(() => {
		telemetry.capture('web_recap_opened', { period });
		dialog?.focus();
		let frame = 0;
		let last = performance.now();
		const loop = (now: number) => {
			player.tick(now - last);
			last = now;
			frame = requestAnimationFrame(loop);
		};
		frame = requestAnimationFrame(loop);
		const onVisibility = () => {
			if (document.visibilityState === 'hidden') player.pause();
		};
		document.addEventListener('visibilitychange', onVisibility);
		const overflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(holdTimer);
			document.removeEventListener('visibilitychange', onVisibility);
			document.body.style.overflow = overflow;
		};
	});
</script>

<div
	bind:this={dialog}
	class="story fixed inset-0 z-50 flex justify-center outline-none"
	role="dialog"
	aria-modal="true"
	aria-label="Your {periodName(recap)} recap"
	tabindex="-1"
	onkeydown={onKeydown}
	data-testid="recap-story"
>
	<div
		class="stage relative h-full w-full max-w-[34rem] overflow-hidden"
		data-kind={player.current}
	>
		<div class="aurora" aria-hidden="true"></div>

		<div class="absolute inset-x-0 top-0 z-30 flex flex-col gap-3 px-4 pt-4">
			<div class="flex gap-1.5" aria-hidden="true">
				{#each player.cards as kind, i (kind)}
					<span class="segment">
						<span class="segment-fill" style="transform: scaleX({player.segmentProgress(i)})"
						></span>
					</span>
				{/each}
			</div>
			<div class="flex items-center justify-between">
				<span class="text-sm font-semibold text-[var(--lv-text-secondary)]">
					{player.index + 1} / {player.cards.length}
				</span>
				<div class="flex gap-1">
					<button
						type="button"
						class="icon-button"
						aria-label={player.paused ? 'Play' : 'Pause'}
						onclick={() => player.togglePause()}
					>
						{#if player.paused}<Play class="size-5" />{:else}<Pause class="size-5" />{/if}
					</button>
					<button type="button" class="icon-button" aria-label="Close recap" onclick={onClose}>
						<X class="size-5" />
					</button>
				</div>
			</div>
		</div>

		<button
			type="button"
			class="tap left-0 w-[30%]"
			aria-label="Previous card"
			onpointerdown={pressStart}
			onpointerup={() => pressEnd('back')}
			onpointerleave={pressCancel}
			onpointercancel={pressCancel}
			onkeydown={(e) => e.key === 'Enter' && player.previous()}
		></button>
		<button
			type="button"
			class="tap right-0 w-[70%]"
			aria-label="Next card"
			onpointerdown={pressStart}
			onpointerup={() => pressEnd('forward')}
			onpointerleave={pressCancel}
			onpointercancel={pressCancel}
			onkeydown={(e) => e.key === 'Enter' && player.next()}
		></button>

		<!-- Above the tap zones but click-through, so only the summary's buttons
		     take the pointer and a tap anywhere else still turns the page. -->
		<div
			class="pointer-events-none relative z-20 h-full"
			role="group"
			aria-roledescription="slide"
			aria-label="{player.index + 1} of {player.cards.length}"
			aria-live="polite"
		>
			{#key player.index}
				{#if player.current}
					<RecapCard
						{recap}
						kind={player.current}
						{sharing}
						onShare={() => void share()}
						onReplay={() => player.restart()}
					/>
				{/if}
			{/key}
		</div>

		{#if shareError}
			<p
				class="absolute inset-x-6 bottom-6 z-30 rounded-lg bg-[var(--lv-surface)] p-3 text-sm"
				role="alert"
			>
				{shareError}
			</p>
		{/if}
	</div>
</div>

<style>
	.story {
		background: rgb(var(--lv-background-rgb) / 0.96);
		backdrop-filter: blur(12px);
	}
	.stage {
		background: var(--lv-background-base);
		--hue-a: var(--lv-primary);
		--hue-b: var(--lv-secondary);
	}
	.stage[data-kind='captures'],
	.stage[data-kind='chats'] {
		--hue-a: var(--lv-primary);
		--hue-b: var(--lv-accent);
	}
	.stage[data-kind='rhythm'],
	.stage[data-kind='themes'] {
		--hue-a: var(--lv-secondary);
		--hue-b: var(--lv-primary);
	}
	.stage[data-kind='streak'],
	.stage[data-kind='achievements'] {
		--hue-a: var(--lv-accent);
		--hue-b: var(--lv-secondary);
	}
	.aurora {
		position: absolute;
		inset: -30%;
		background:
			radial-gradient(40% 35% at 25% 25%, var(--hue-a), transparent 70%),
			radial-gradient(45% 40% at 80% 75%, var(--hue-b), transparent 70%);
		opacity: 0.38;
		filter: blur(40px);
		transition: background 800ms var(--lv-ease-lumen, ease);
		animation: drift 14s ease-in-out infinite alternate;
	}
	.segment {
		position: relative;
		height: 3px;
		flex: 1;
		overflow: hidden;
		border-radius: 999px;
		background: rgb(var(--lv-primary-rgb) / 0.22);
	}
	.segment-fill {
		position: absolute;
		inset: 0;
		background: var(--lv-text-primary);
		transform-origin: left;
	}
	.icon-button {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: 999px;
		color: var(--lv-text-primary);
	}
	.icon-button:hover {
		background: var(--lv-surface);
	}
	.icon-button:focus-visible,
	.tap:focus-visible {
		outline: 2px solid var(--lv-accent);
		outline-offset: -4px;
	}
	.tap {
		position: absolute;
		top: 5rem;
		bottom: 0;
		z-index: 15;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	@keyframes drift {
		from {
			transform: translate3d(-4%, -2%, 0) rotate(0deg);
		}
		to {
			transform: translate3d(4%, 3%, 0) rotate(8deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.aurora {
			animation: none;
			transition: none;
		}
	}
</style>
