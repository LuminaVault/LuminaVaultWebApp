<script lang="ts">
	/**
	 * "What I learned this week" on `/today`: what Lumina picked up since last
	 * week, in two groups, each item kept or forgotten in place.
	 *
	 * "About you" is proposed SOUL.md changes; "Your decisions & preferences"
	 * is new memories of those two kinds. Edit opens the memory in
	 * `/memories`, where the full editor already lives. Answers are
	 * optimistic (`LearnedDigestState`): the item leaves at the click and
	 * comes back, in its old place, if the server refuses.
	 *
	 * The section carries `id="learned"`, and `/today?learned=1` — the web
	 * twin of the iOS push's `luminavault://learned` — scrolls to it and
	 * moves focus to the heading (`focusHeading`).
	 */
	import { resolve } from '$app/paths';
	import { Lock } from '@lucide/svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		formatLearnedDate,
		formatLearnedRange,
		kindLabel,
		LEARNED_ANCHOR,
		LEARNED_EMPTY
	} from '#lib/learned/learned.js';
	import type { LearnedDigestState } from '#lib/learned/learned-digest.svelte.js';

	interface Props {
		digest: LearnedDigestState;
		locale?: string;
	}

	let { digest, locale }: Props = $props();

	let heading = $state<HTMLHeadingElement | null>(null);

	/** For the deep link: bring the section into view and announce it. */
	export function focusHeading() {
		heading?.scrollIntoView({ block: 'start' });
		heading?.focus({ preventScroll: true });
	}

	const range = $derived(
		digest.since && digest.until ? formatLearnedRange(digest.since, digest.until, locale) : ''
	);
</script>

<section
	id={LEARNED_ANCHOR}
	class="flex scroll-mt-20 flex-col gap-4"
	aria-labelledby="learned-heading"
>
	<div>
		<h2
			bind:this={heading}
			id="learned-heading"
			tabindex="-1"
			class="text-base font-semibold focus:outline-none"
		>
			What I learned this week
		</h2>
		<p class="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-sm">
			{#if range}
				<span class="tabular-nums">{range}</span>
				<span aria-hidden="true">·</span>
			{/if}
			<span class="inline-flex items-center gap-1">
				<Lock class="size-3.5" aria-hidden="true" />
				Private to you
			</span>
		</p>
	</div>

	{#if digest.status === 'loading'}
		<p class="text-muted-foreground text-sm">Checking what I learned…</p>
	{:else if digest.status === 'failed'}
		<p class="text-muted-foreground text-sm">Couldn't load what I learned this week.</p>
	{:else if digest.count === 0}
		<p class="text-muted-foreground border-border/70 rounded-lg border p-3 text-sm">
			{LEARNED_EMPTY}
		</p>
	{:else}
		{#if digest.soulChanges.length > 0}
			<section class="flex flex-col gap-2" aria-labelledby="learned-about-you">
				<h3 id="learned-about-you" class="lv-kicker">About you</h3>
				<ul class="flex flex-col gap-2">
					{#each digest.soulChanges as change (change.id)}
						<li
							class="border-border/70 bg-card/40 flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
						>
							<div class="flex min-w-0 flex-col gap-1">
								<p class="text-sm font-medium">{change.title}</p>
								<p class="text-muted-foreground text-xs leading-relaxed">{change.summary}</p>
							</div>
							<div
								class="flex shrink-0 items-center gap-1.5"
								role="group"
								aria-label="Keep or forget: {change.title}"
							>
								<Button size="sm" onclick={() => void digest.decideSoulChange(change.id, 'keep')}>
									Keep
								</Button>
								<Button
									size="sm"
									variant="outline"
									onclick={() => void digest.decideSoulChange(change.id, 'forget')}
								>
									Forget
								</Button>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if digest.memories.length > 0}
			<section class="flex flex-col gap-2" aria-labelledby="learned-decisions">
				<h3 id="learned-decisions" class="lv-kicker">Your decisions &amp; preferences</h3>
				<ul class="flex flex-col gap-2">
					{#each digest.memories as memory (memory.id)}
						<li
							class="border-border/70 bg-card/40 flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
						>
							<div class="flex min-w-0 flex-col gap-1">
								<p class="line-clamp-2 text-sm font-medium">{memory.snippet}</p>
								<p class="text-muted-foreground flex items-center gap-2 text-xs">
									<Badge variant="outline">{kindLabel(memory.kind)}</Badge>
									<time datetime={memory.createdAt}>
										{formatLearnedDate(memory.createdAt, locale)}
									</time>
								</p>
							</div>
							<div
								class="flex shrink-0 items-center gap-1.5"
								role="group"
								aria-label="Keep, edit or forget: {memory.snippet}"
							>
								<Button size="sm" onclick={() => void digest.decideMemory(memory.id, 'keep')}>
									Keep
								</Button>
								<Button
									size="sm"
									variant="outline"
									href={resolve(`memories?memory=${encodeURIComponent(memory.id)}`)}
								>
									Edit
								</Button>
								<Button
									size="sm"
									variant="outline"
									onclick={() => void digest.decideMemory(memory.id, 'forget')}
								>
									Forget
								</Button>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</section>
