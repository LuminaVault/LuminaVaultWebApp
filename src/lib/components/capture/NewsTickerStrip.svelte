<script lang="ts">
	/**
	 * Breaking news, one row under the glance strip.
	 *
	 * Headline, source, time and a link that opens the publisher — never a
	 * body. Absent entirely when the news-ticker plugin is not installed or
	 * is switched off; a stored snapshot keeps it useful offline and says
	 * so. Kept to one row for the same reason the glance strip is: anything
	 * taller pushes the composer off the screen.
	 */
	import { resolve } from '$app/paths';
	import type { NewsTicker } from '#lib/news/news-ticker.svelte.js';

	let { ticker }: { ticker: NewsTicker } = $props();
</script>

{#if !ticker.hidden}
	<section class="flex flex-col gap-2" aria-label="Breaking news">
		<div class="flex items-baseline justify-between gap-3">
			<h2 class="lv-kicker">
				Breaking news
				{#if ticker.stale}
					<span class="text-muted-foreground ml-2 normal-case tracking-normal"
						>· updated earlier</span
					>
				{/if}
			</h2>
			<a
				href={resolve('marketplace/news-ticker')}
				class="text-muted-foreground text-xs hover:underline"
			>
				Manage
			</a>
		</div>
		{#if ticker.ticker.status === 'loading'}
			<div class="bg-muted h-12 animate-pulse rounded-lg" aria-hidden="true"></div>
		{:else}
			<ul class="flex snap-x gap-2 overflow-x-auto pb-1" role="list">
				{#each ticker.items.slice(0, 12) as item (item.id)}
					<li class="shrink-0 snap-start">
						<a
							href={item.url ?? undefined}
							target="_blank"
							rel="noopener"
							class="bg-card border-border/60 flex w-64 flex-col gap-1 rounded-lg border px-3 py-2 text-left hover:border-foreground/30"
						>
							<span class="text-muted-foreground flex gap-1 text-[11px]">
								<span class="truncate">{item.source}</span>
								<span aria-hidden="true">·</span>
								<span>{ticker.relative(item)}</span>
							</span>
							<span class="line-clamp-2 text-sm">{item.title}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="text-muted-foreground text-[11px]">
			Headlines from publishers' own feeds. Links open the publisher.
		</p>
	</section>
{/if}
