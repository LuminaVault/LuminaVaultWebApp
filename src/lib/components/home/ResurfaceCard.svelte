<script lang="ts">
	/**
	 * "To revisit": one memory worth another look, on Home.
	 *
	 * Three are asked for up front, so an answer moves straight to the next
	 * without a round trip; when the three are answered the card is gone for
	 * the day. Each answer is optimistic — the next memory shows at the click
	 * and the answered one comes back if the server refuses it.
	 *
	 * Lazy-loaded by `/home` for the route's size budget
	 * (`e2e/bundle-budget.e2e.ts`). Renders nothing while loading, when there
	 * is nothing to revisit and when the request fails: an empty card would
	 * be a chore with nothing in it, and a placeholder that then vanishes for
	 * most accounts would only push the feed around.
	 */
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import ReviewActions from '#lib/components/resurface/ReviewActions.svelte';
	import type { ReviewAction } from '#lib/resurface/resurface.js';
	import { createResurfaceQueue } from '#lib/resurface/resurface-queue.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';

	const queue = createResurfaceQueue({ api: session.api, limit: 3 });
	/** How many the card started with, for "1 of 3". */
	let total = $state(0);
	let snippetLink = $state<HTMLAnchorElement | null>(null);

	onMount(() => {
		void queue.load().then(() => (total = queue.items.length));
	});

	const item = $derived(queue.current);
	const position = $derived(total - queue.items.length + 1);

	async function review(action: ReviewAction) {
		if (!item) return;
		const answered = item.memoryId;
		void queue.review(answered, action);
		// The buttons stay where they were; move focus to the new memory so a
		// keyboard or screen-reader user hears what they are now answering.
		await tick();
		if (queue.current && queue.current.memoryId !== answered) snippetLink?.focus();
	}
</script>

{#if item}
	<section
		class="lv-glass-card flex flex-col gap-3 rounded-2xl px-4 py-3"
		aria-labelledby="resurface-card-heading"
	>
		<div class="flex items-center justify-between gap-2">
			<h2 id="resurface-card-heading" class="lv-kicker">To revisit</h2>
			{#if total > 1}
				<span class="text-muted-foreground text-[11px] tabular-nums">
					{Math.min(position, total)} of {total}
				</span>
			{/if}
		</div>
		<div class="flex flex-col gap-1">
			<a
				bind:this={snippetLink}
				href={resolve(`memories?memory=${encodeURIComponent(item.memoryId)}`)}
				class="hover:text-primary focus-visible:ring-ring line-clamp-3 rounded-sm text-sm leading-relaxed font-medium focus-visible:ring-2 focus-visible:outline-none"
			>
				{item.snippet}
			</a>
			<p class="text-muted-foreground text-xs">{item.why}</p>
		</div>
		<ReviewActions label="When to see this again" onreview={(action) => void review(action)} />
	</section>
{/if}
