<script lang="ts">
	import { onDestroy } from 'svelte';
	import ChatMessageBubble from '$lib/components/chat/ChatMessageBubble.svelte';
	import FallbackBanner from '$lib/components/chat/FallbackBanner.svelte';
	import type { ChatViewModel } from '$lib/chat/chat-view-model.svelte';

	let {
		vm,
		emptyHeadline = 'What would you like to explore today?',
		emptySupporting = 'Ask anything. Lumina pulls from your vault and recent learnings.',
		suggestions = [] as string[]
	}: {
		vm: ChatViewModel;
		emptyHeadline?: string;
		emptySupporting?: string;
		suggestions?: string[];
	} = $props();

	const NEAR_BOTTOM_THRESHOLD_PX = 96;

	let scrollViewport = $state<HTMLDivElement | null>(null);
	let scrollAnchor = $state<HTMLDivElement | null>(null);
	let stickToBottom = $state(true);
	let scheduledScrollFrame: number | null = null;

	$effect(() => {
		vm.pendingAssistant;
		vm.messages.length;
		vm.pendingSources.length;
		vm.pendingFollowUps.length;
		vm.phase;
		vm.error;
		scheduleThreadScroll(vm.isStreaming ? 'instant' : 'smooth');
	});

	const showEmpty = $derived(vm.messages.length === 0 && !vm.isStreaming && !vm.hasPendingAssistant);
	const failedMessage = $derived(typeof vm.phase === 'object' ? vm.phase.failed : null);

	onDestroy(() => {
		if (scheduledScrollFrame !== null) cancelAnimationFrame(scheduledScrollFrame);
	});

	function updateStickiness(): void {
		stickToBottom = isNearBottom();
	}

	function isNearBottom(): boolean {
		if (!scrollViewport) return true;
		const remaining =
			scrollViewport.scrollHeight - scrollViewport.scrollTop - scrollViewport.clientHeight;
		return remaining <= NEAR_BOTTOM_THRESHOLD_PX;
	}

	function scheduleThreadScroll(behavior: ScrollBehavior): void {
		if (!scrollAnchor) return;
		if (!stickToBottom && !isNearBottom()) return;
		if (scheduledScrollFrame !== null) return;

		scheduledScrollFrame = requestAnimationFrame(() => {
			scheduledScrollFrame = null;
			scrollAnchor?.scrollIntoView({ behavior, block: 'end' });
			stickToBottom = true;
		});
	}
</script>

<div class="flex min-h-0 flex-1 flex-col">
	<div bind:this={scrollViewport} onscroll={updateStickiness} class="flex-1 overflow-y-auto px-4 py-4 md:px-6">
		<div class="mx-auto flex max-w-3xl flex-col gap-4">
			{#if vm.isLoading}
				<p class="text-muted-foreground text-sm">Loading conversation…</p>
			{:else if showEmpty}
				<div class="flex flex-col items-center gap-6 py-8 text-center">
					<img
						src="/brand/hermie-hero.png"
						alt=""
						class="size-24 drop-shadow-[0_0_24px_rgb(0_212_255/0.35)]"
					/>
					<div>
						<h2 class="text-xl font-semibold">{emptyHeadline}</h2>
						<p class="text-muted-foreground mt-2 max-w-md text-sm">{emptySupporting}</p>
					</div>
					{#if suggestions.length > 0}
						<div class="flex w-full max-w-lg flex-col gap-2">
							<p class="text-muted-foreground text-left text-xs font-medium uppercase tracking-wide">
								Quick actions
							</p>
							<div class="flex flex-wrap justify-center gap-2">
								{#each suggestions as suggestion (suggestion)}
									<button
										type="button"
										class="border-border hover:border-primary/40 hover:bg-primary/10 rounded-xl border px-3 py-2 text-left text-sm transition-colors"
										onclick={() => vm.sendSuggestion(suggestion)}
									>
										{suggestion}
									</button>
								{/each}
							</div>
						</div>
					{/if}
				</div>
			{:else}
				{#if vm.fallbackNotice}
					<FallbackBanner notice={vm.fallbackNotice} />
				{/if}

				{#each vm.messages as message, index (message.id)}
					<ChatMessageBubble
						{message}
						onFollowUp={index === vm.messages.length - 1 ? (text) => vm.sendSuggestion(text) : undefined}
					/>
				{/each}

				{#if vm.hasPendingAssistant}
					<ChatMessageBubble
						message={{
							role: 'assistant',
							content: vm.pendingAssistant,
							sources: vm.pendingSources
						}}
						pending={vm.isStreaming}
					/>
				{/if}

				{#if vm.pendingFollowUps.length > 0 && !vm.isStreaming}
					<div class="flex flex-wrap gap-2">
						{#each vm.pendingFollowUps as suggestion (suggestion)}
							<button
								type="button"
								class="border-border hover:border-primary/40 rounded-full border px-3 py-1 text-xs"
								onclick={() => vm.sendSuggestion(suggestion)}
							>
								{suggestion}
							</button>
						{/each}
					</div>
				{/if}

				{#if failedMessage}
					<p class="text-destructive text-sm" role="alert">{failedMessage}</p>
				{/if}

				{#if vm.error}
					<p class="text-destructive text-sm" role="alert">{vm.error}</p>
				{/if}
			{/if}

			<div bind:this={scrollAnchor} aria-hidden="true"></div>
		</div>
	</div>
</div>
