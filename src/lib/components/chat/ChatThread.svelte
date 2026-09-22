<script lang="ts">
	import { resolve } from '$app/paths';
	import ChatMessageBubble from '$lib/components/chat/ChatMessageBubble.svelte';
	import CerberusIndicator from '$lib/components/chat/CerberusIndicator.svelte';
	import FallbackBanner from '$lib/components/chat/FallbackBanner.svelte';
	import ParallelComparison from '$lib/components/chat/ParallelComparison.svelte';
	import ToolTrail from '$lib/components/chat/ToolTrail.svelte';
	import AgentTerminal from '$lib/components/chat/AgentTerminal.svelte';
	import ApprovalPrompt from '$lib/components/chat/ApprovalPrompt.svelte';
	import ArtifactStrip from '$lib/components/chat/ArtifactStrip.svelte';
	import ContextMeter from '$lib/components/chat/ContextMeter.svelte';
	import type { ChatViewModel } from '$lib/chat/chat-view-model.svelte';
	// `flyUp`, not `svelte/transition`'s `fly`: the built-in consults nothing,
	// and a JS transition has no stylesheet behind it to catch it.
	import { flyUp, scheduleThrottledScroll } from '$lib/motion';

	let {
		vm,
		emptyHeadline = 'Your brain is listening.',
		emptySupporting = 'Ask anything you have ever captured — recall pulls from your vault with sources.',
		suggestions = [] as string[]
	}: {
		vm: ChatViewModel;
		emptyHeadline?: string;
		emptySupporting?: string;
		suggestions?: string[];
	} = $props();

	let scrollAnchor = $state<HTMLDivElement | null>(null);
	let lastMessageCount = $state(0);

	$effect(() => {
		const count = vm.messages.length;
		const force = count !== lastMessageCount;
		lastMessageCount = count;
		queueMicrotask(() => scheduleThrottledScroll(scrollAnchor, { force }));
	});

	// A reply streams into `pendingAssistant` a token at a time, growing the
	// thread without changing the message count, so it needs its own effect.
	// Once it empties again the turn has been committed to `messages` and the
	// effect above does the scrolling, which is why this one only acts while
	// there is pending text.
	$effect(() => {
		if (vm.pendingAssistant.length > 0) {
			queueMicrotask(() => scheduleThrottledScroll(scrollAnchor, { force: false }));
		}
	});

	const showEmpty = $derived(
		vm.messages.length === 0 && !vm.isStreaming && !vm.hasPendingAssistant
	);
	const failedMessage = $derived(typeof vm.phase === 'object' ? vm.phase.failed : null);
</script>

<div class="flex min-h-0 flex-1 flex-col">
	<div class="flex-1 overflow-y-auto px-4 py-4 md:px-6">
		<div class="mx-auto flex max-w-3xl flex-col gap-4">
			{#if vm.isLoading}
				<p class="text-muted-foreground text-sm">Loading conversation…</p>
			{:else if showEmpty}
				<div
					class="flex flex-col items-center gap-6 py-8 text-center"
					transition:flyUp={{ y: 12, duration: 280 }}
				>
					<img
						src="/brand/hermie-hero.webp"
						alt=""
						class="size-24 object-contain drop-shadow-[0_0_24px_rgb(0_212_255/0.35)]"
						width="687"
						height="1024"
						loading="lazy"
						decoding="async"
					/>
					<div>
						<h2 class="text-xl font-semibold lv-display">{emptyHeadline}</h2>
						<p class="text-muted-foreground mt-2 max-w-md text-sm">{emptySupporting}</p>
					</div>
					{#if suggestions.length > 0}
						<div class="flex w-full max-w-lg flex-col gap-2">
							<p
								class="text-muted-foreground text-left text-xs font-medium uppercase tracking-wide"
							>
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
				{#if vm.routing}
					<div class="flex flex-col gap-1.5">
						<CerberusIndicator routing={vm.routing} usage={vm.routeUsage} />
						<ContextMeter routing={vm.routing} usage={vm.routeUsage} />
					</div>
				{/if}
				{#if vm.fallbackNotice}
					<FallbackBanner notice={vm.fallbackNotice} />
				{/if}
				{#if vm.parallelOutputs.length > 0}
					<ParallelComparison
						outputs={vm.parallelOutputs}
						strategy={vm.multiModelStrategy}
						status={vm.parallelStatus}
					/>
				{/if}

				{#each vm.messages as message, index (message.id)}
					<ChatMessageBubble
						{message}
						onFollowUp={index === vm.messages.length - 1
							? (text) => vm.sendSuggestion(text)
							: undefined}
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

				<!-- An escalated turn: the trail of what the agent did, the
				     answer as it streams from the run feed, and the decision
				     it is blocked on. All three are absent on an ordinary turn. -->
				<ToolTrail
					items={vm.toolTrail}
					running={vm.phase === 'delegated'}
					toolCount={vm.runFollower?.toolCallCount ?? 0}
					onPreviewEvent={(seq) =>
						vm.preview.open({
							kind: 'toolOutput',
							runID: vm.runFollower?.runID ?? '',
							seq
						})}
				/>

				<AgentTerminal
					entries={vm.runFollower?.terminal ?? []}
					running={vm.phase === 'delegated'}
				/>

				{#if vm.runFollower?.pendingApproval}
					<ApprovalPrompt
						item={vm.runFollower.pendingApproval}
						onRespond={(choice: string) => vm.respondToApproval(choice)}
					/>
				{/if}

				<ArtifactStrip sessionID={vm.runSessionID} store={vm.preview} />

				{#if vm.delegatedAnswer.length > 0}
					<ChatMessageBubble
						message={{ role: 'assistant', content: vm.delegatedAnswer }}
						pending={vm.phase === 'delegated'}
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
					<div class="flex flex-col gap-2" role="alert">
						<p class="text-destructive text-sm">{failedMessage}</p>
						{#if vm.recoveryRetryAfterSeconds !== null && vm.recoveryRetryAfterSeconds > 0}
							<p class="text-muted-foreground text-xs">
								{vm.recoveryRetryAfterSeconds >= 3600
									? `Resets in ${Math.floor(vm.recoveryRetryAfterSeconds / 3600)}h.`
									: `Resets in ${Math.max(1, Math.floor(vm.recoveryRetryAfterSeconds / 60))} min.`}
							</p>
						{/if}
						<!--
							No `upgrade` button here on purpose, even though the server sends
							that CTA: subscriptions are bought through StoreKit in the iOS app
							and this app has no billing route, so the button would be a dead
							end. The server's own message already says upgrading is an option;
							"Add API key" is the CTA that is actually actionable on the web.
						-->
						{#if vm.recoveryActions.length > 0}
							<div class="flex flex-wrap gap-2">
								{#if vm.recoveryActions.includes('add_key')}
									<a
										href={resolve('/settings/intelligence')}
										class="text-primary text-sm font-medium underline-offset-4 hover:underline"
									>
										Add API key
									</a>
								{/if}
								{#if vm.recoveryActions.includes('switch_to_managed')}
									<button
										type="button"
										class="text-primary text-sm font-medium underline-offset-4 hover:underline"
										onclick={() => void vm.switchToManagedBrain()}
									>
										Use managed brain
									</button>
								{/if}
							</div>
						{/if}
					</div>
				{/if}

				{#if vm.error}
					<p class="text-destructive text-sm" role="alert">{vm.error}</p>
				{/if}
			{/if}

			<div bind:this={scrollAnchor} aria-hidden="true"></div>
		</div>
	</div>
</div>
