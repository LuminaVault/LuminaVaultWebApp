<script lang="ts">
	/**
	 * Three numbers and, at most, one thing to do.
	 *
	 * This is not a dashboard in miniature. It sits between the composer and
	 * the feed, so anything that grows here — a chart, a period picker, a
	 * second action — pushes the box people came to type in off the screen.
	 * A tile with no number shows an em dash rather than an error: the
	 * dashboard is where a failure is worth explaining.
	 */
	import { resolve } from '$app/paths';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import { Button } from '$lib/components/ui/button';
	import { cardValue } from '$lib/dashboard/card-state';
	import type { HomeGlance } from '$lib/home/home-glance.svelte';
	import { ArrowRight } from '@lucide/svelte';

	let { glance }: { glance: HomeGlance } = $props();

	const summary = $derived(cardValue(glance.summary));
	const revisit = $derived(cardValue(glance.revisit));

	function plural(count: number, one: string, many: string): string {
		return count === 1 ? one : many;
	}
</script>

{#if !glance.allTilesFailed}
	<section class="flex flex-col gap-3" aria-label="At a glance">
		<div class="grid grid-cols-3 gap-2">
			<MetricTile label="Today" value={summary ? summary.memoriesToday : '—'} />
			<MetricTile label="Streak" value={summary ? `${summary.streakDays}d` : '—'} />
			<MetricTile label="To revisit" value={revisit ?? '—'} />
		</div>

		{#if glance.recommendation?.kind === 'sync'}
			{@const count = glance.recommendation.count}
			<div class="flex items-center justify-between gap-3">
				<p class="text-muted-foreground text-xs">
					{count}
					{plural(count, 'capture', 'captures')} not learned yet
				</p>
				<!-- The row deliberately stays put when a compile fails, so the
				     button is the only place that can say so. Disappearing is
				     what success looks like. -->
				<!-- `data-guide` anchors the guided-start spotlight for step
				     `sync_learn` (docs/guided-start.md). -->
				<Button
					variant="outline"
					size="sm"
					disabled={glance.syncing}
					onclick={() => glance.syncAndLearn()}
					data-guide="sync"
				>
					{glance.syncFailed ? "Couldn't sync — retry" : 'Sync & Learn'}
				</Button>
			</div>
		{:else if glance.recommendation?.kind === 'review'}
			{@const count = glance.recommendation.count}
			<div class="flex items-center justify-between gap-3">
				<p class="text-muted-foreground text-xs">
					{count}
					{plural(count, 'memory', 'memories')} to revisit today
				</p>
				<a
					href={resolve('/today')}
					class="text-muted-foreground hover:text-foreground text-xs transition-colors"
				>
					Daily review
				</a>
			</div>
		{/if}

		<div class="flex justify-end">
			<!-- The dashboard is one click from where it used to live, so the
			     demotion is discoverable without opening the nav. -->
			<a
				href={resolve('/dashboard')}
				class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs transition-colors"
			>
				See dashboard
				<ArrowRight class="size-3" aria-hidden="true" />
			</a>
		</div>
	</section>
{/if}
