<script lang="ts">
	/*
	 * What the assistant did in the app on this turn. A chip for each change
	 * it made; a card with Cancel / Confirm for each one it asks about first.
	 * Every word comes from the server's summary or its answer, never from the
	 * model's reply.
	 */
	import { Check } from '@lucide/svelte';
	import type { AssistantAction, AssistantActions } from '#lib/chat/assistant-actions.svelte.js';

	let {
		store,
		streaming = false
	}: {
		store: AssistantActions;
		/** The reply is still arriving. The server saves it only when it ends,
		 *  so a card waits rather than answer before the reply it belongs to. */
		streaming?: boolean;
	} = $props();

	function removes(action: AssistantAction): boolean {
		return action.resource?.change === 'deleted' || action.summary.startsWith('Forget this memory');
	}
</script>

{#if store.chips.length > 0}
	<ul class="flex flex-wrap gap-2 self-start" aria-label="Done" data-testid="assistant-chips">
		{#each store.chips as chip (chip.id)}
			<li
				class="bg-muse-agent-bubble text-muse-text action-edge flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px]"
			>
				<Check class="text-primary size-3.5 shrink-0" aria-hidden="true" />
				<span>{chip.summary}</span>
			</li>
		{/each}
	</ul>
{/if}

{#each store.cards as card (card.id)}
	{@const resolution = store.resolutions[card.id]}
	{@const busy = store.busy[card.id] === true}
	{@const error = store.errors[card.id]}
	<section
		class="bg-muse-agent-bubble text-muse-text action-edge flex w-full max-w-[94%] flex-col gap-2 self-start rounded-2xl p-4"
		aria-label="Confirm"
		data-testid="assistant-confirm-card"
	>
		<p class="text-[15px] leading-snug font-semibold">{card.summary}</p>
		{#if resolution}
			<p class="text-muse-text-secondary text-[13px]" role="status">{resolution.message}</p>
		{:else}
			{#if error}
				<p class="text-destructive text-[13px]" role="alert">{error}</p>
			{/if}
			<div class="mt-1 flex items-center justify-end gap-2">
				<button
					type="button"
					class="bg-muse-pill text-muse-text min-h-11 rounded-full px-4 text-sm font-medium disabled:opacity-60"
					disabled={busy || streaming}
					onclick={() => void store.cancel(card)}
				>
					Cancel
				</button>
				<button
					type="button"
					class={[
						'min-h-11 rounded-full px-4 text-sm font-semibold disabled:opacity-60',
						removes(card) ? 'bg-destructive text-white' : 'bg-muse-user-bubble text-muse-user-text'
					]}
					disabled={busy || streaming}
					aria-busy={busy}
					onclick={() => void store.confirm(card)}
				>
					{removes(card) ? 'Delete' : 'Confirm'}
				</button>
			</div>
		{/if}
	</section>
{/each}

<style>
	/* Light mode only: the agent fill on the near-white canvas needs an edge. */
	.action-edge {
		box-shadow: inset 0 0 0 1px var(--muse-agent-bubble-stroke);
	}
</style>
