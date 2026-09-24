<script lang="ts">
	// Ratings summary, the form for leaving one, and everyone else's.
	import { Button } from '#lib/components/ui/button/index.js';
	import type { MarketplacePlugin, MarketplaceReview } from '#lib/marketplace/types.js';
	import Star from '@lucide/svelte/icons/star';

	let {
		plugin,
		reviews,
		rating = $bindable(),
		body = $bindable(),
		onSubmit
	}: {
		plugin: MarketplacePlugin;
		reviews: MarketplaceReview[];
		rating: number;
		body: string;
		onSubmit: () => void;
	} = $props();

	function submit(event: SubmitEvent) {
		event.preventDefault();
		onSubmit();
	}
</script>

<section class="mt-8" aria-labelledby="reviews-heading">
	<div class="flex items-center justify-between gap-3">
		<h3 id="reviews-heading" class="font-semibold">Ratings and reviews</h3>
		<p class="flex items-center gap-1 text-sm">
			<Star class="size-4" aria-hidden="true" />{plugin.ratingAverage.toFixed(1)} ({plugin.ratingCount})
		</p>
	</div>

	<form class="border-border mt-4 rounded-2xl border p-4" onsubmit={submit}>
		<label class="text-sm font-medium" for="rating">Your rating</label>
		<select
			id="rating"
			class="border-input bg-background mt-2 block rounded-lg border px-2.5 py-1.5 text-sm"
			bind:value={rating}
		>
			{#each [5, 4, 3, 2, 1] as value (value)}<option {value}>{value} stars</option>{/each}
		</select>
		<label class="mt-4 block text-sm font-medium" for="review-body">Review</label>
		<textarea
			id="review-body"
			class="border-input bg-background mt-2 w-full rounded-lg border px-2.5 py-1 text-sm"
			rows="3"
			maxlength="2000"
			bind:value={body}></textarea>
		<Button class="mt-3" type="submit" variant="outline">Save review</Button>
	</form>

	{#if reviews.length === 0}
		<p class="text-muted-foreground mt-4 text-sm">No reviews yet.</p>
	{:else}
		<div class="mt-4 grid gap-3 sm:grid-cols-2">
			{#each reviews as review (review.id)}
				<article class="border-border rounded-2xl border p-4">
					<p class="flex items-center justify-between gap-3 text-sm">
						<strong>{review.authorUsername}</strong><span>{review.rating}/5</span>
					</p>
					{#if review.body}
						<p class="text-muted-foreground mt-2 text-sm leading-6">{review.body}</p>
					{/if}
				</article>
			{/each}
		</div>
	{/if}
</section>
