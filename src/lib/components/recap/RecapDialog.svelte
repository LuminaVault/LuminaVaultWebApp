<script lang="ts">
	/**
	 * The recap: what the last 7 or 30 local days looked like.
	 *
	 * Opened from "Your week" on Home and loaded only then — this is a
	 * dynamic import, so none of it is charged to the `/home` route node.
	 *
	 * The chart is hand-rolled SVG, the same approach as `/analytics`: four
	 * stacked series is not worth chart.js. Colours come from the
	 * `--lv-recap-*` tokens so it follows light and dark. A bar is a button —
	 * click or Enter/Space selects the day and the line under the chart
	 * spells out that day's numbers, so the chart is readable without hover
	 * and without colour.
	 */
	import { Lock, Share2 } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { toast } from 'svelte-sonner';
	import type { ApiClient } from '#lib/api/client.js';
	import MetricTile from '#lib/components/parity/MetricTile.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { flyUp } from '#lib/motion.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import {
		SERIES,
		dayAriaLabel,
		deltaHint,
		formatDay,
		formatRange,
		highlightIsMemory,
		highlightLabel,
		plural,
		rangeTitle,
		stackedBars,
		type MeRecap,
		type RecapRange
	} from '#lib/recap/recap.js';

	let {
		open = $bindable(false),
		initial,
		api
	}: {
		open?: boolean;
		/** The 7-day recap Home already has, so the dialog opens with no wait. */
		initial: MeRecap;
		api: ApiClient;
	} = $props();

	// Seeded once from the prop; afterwards each range is cached here.
	// svelte-ignore state_referenced_locally
	let cache = $state<Partial<Record<RecapRange, MeRecap>>>({ [initial.range]: initial });
	// svelte-ignore state_referenced_locally
	let range = $state<RecapRange>(initial.range);
	let loading = $state(false);
	let loadError = $state<string | null>(null);
	let selectedIndex = $state<number | null>(null);
	let sharing = $state(false);

	const recap = $derived(cache[range] ?? null);

	const CHART_WIDTH = 320;
	const CHART_HEIGHT = 120;
	const bars = $derived(recap ? stackedBars(recap.daily, CHART_WIDTH, CHART_HEIGHT) : []);
	const selectedDay = $derived(
		selectedIndex === null ? null : (recap?.daily[selectedIndex] ?? null)
	);

	const TABS: { id: RecapRange; label: string }[] = [
		{ id: '7d', label: '7 days' },
		{ id: '30d', label: '30 days' }
	];

	const KINDS = [
		{ key: 'decision', label: 'Decisions' },
		{ key: 'preference', label: 'Preferences' },
		{ key: 'fact', label: 'Facts' },
		{ key: 'note', label: 'Notes' }
	] as const;

	async function selectRange(next: RecapRange) {
		if (next === range) return;
		range = next;
		selectedIndex = null;
		if (!cache[next]) await load(next);
	}

	async function load(target: RecapRange) {
		loading = true;
		loadError = null;
		try {
			const value = await api.request<MeRecap>(parityEndpoints.recap(target));
			cache = { ...cache, [target]: value };
		} catch (cause) {
			loadError = cause instanceof Error ? cause.message : 'Could not load the recap.';
		} finally {
			loading = false;
		}
	}

	function toggleDay(index: number) {
		selectedIndex = selectedIndex === index ? null : index;
	}

	function onBarKeydown(event: KeyboardEvent, index: number) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			toggleDay(index);
		} else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault();
			const next = index + (event.key === 'ArrowRight' ? 1 : -1);
			const target = (event.currentTarget as SVGGElement).parentElement?.querySelector<SVGGElement>(
				`[data-bar-index="${next}"]`
			);
			target?.focus();
		}
	}

	function highlightDate(iso: string): string {
		const date = new Date(iso);
		return Number.isNaN(date.getTime())
			? ''
			: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	}

	async function share() {
		if (!recap || sharing) return;
		sharing = true;
		try {
			// Its own chunk: rasterizing is only ever needed on this click.
			const { shareRecap } = await import('#lib/recap/share.js');
			const outcome = await shareRecap(recap, 2);
			if (outcome.kind === 'downloaded') {
				toast.success(outcome.copied ? 'Recap image saved · text copied' : 'Recap image saved');
			}
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not share the recap.');
		} finally {
			sharing = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-lg" showCloseButton={false}>
		<Dialog.Header class="flex-row items-center justify-between gap-3">
			<Dialog.Title class="text-lg font-semibold">{rangeTitle(range)}</Dialog.Title>
			<Dialog.Close>
				{#snippet child({ props })}
					<Button variant="ghost" size="sm" {...props}>Done</Button>
				{/snippet}
			</Dialog.Close>
		</Dialog.Header>

		<div class="flex gap-2" role="tablist" aria-label="Recap range">
			{#each TABS as tab (tab.id)}
				<button
					type="button"
					role="tab"
					aria-selected={range === tab.id}
					class="rounded-full border px-3 py-1 text-xs font-semibold transition-colors {range ===
					tab.id
						? 'border-primary bg-primary/15 text-primary'
						: 'border-border text-muted-foreground hover:border-primary/40'}"
					onclick={() => void selectRange(tab.id)}
				>
					{tab.label}
				</button>
			{/each}
		</div>

		{#if recap}
			<Dialog.Description class="text-muted-foreground flex items-center gap-1.5 text-xs">
				<Lock class="size-3.5" aria-hidden="true" />
				<span>{formatRange(recap.start, recap.end)} · Private to you</span>
			</Dialog.Description>

			<div class="grid grid-cols-2 gap-2">
				{#each SERIES as series (series.key)}
					<MetricTile
						label={series.label}
						value={recap.totals[series.key]}
						hint={deltaHint(recap.totals[series.key], recap.previousTotals[series.key], range)}
					/>
				{/each}
			</div>

			<section class="flex flex-col gap-2" aria-labelledby="recap-daily-heading">
				<h3 id="recap-daily-heading" class="text-sm font-semibold">Daily activity</h3>
				{#key range}
					<div in:flyUp={{ y: 8 }}>
						<svg
							class="h-36 w-full overflow-visible"
							viewBox="0 0 {CHART_WIDTH} {CHART_HEIGHT}"
							preserveAspectRatio="none"
							role="group"
							aria-label="Daily activity, one bar per day"
						>
							<line
								x1="0"
								x2={CHART_WIDTH}
								y1={CHART_HEIGHT - 0.5}
								y2={CHART_HEIGHT - 0.5}
								stroke="currentColor"
								stroke-opacity="0.2"
								vector-effect="non-scaling-stroke"
							/>
							{#each bars as bar (bar.day.date)}
								<g
									role="button"
									tabindex="0"
									data-bar-index={bar.index}
									aria-pressed={selectedIndex === bar.index}
									aria-label={dayAriaLabel(bar.day)}
									class="recap-bar cursor-pointer outline-none"
									class:dimmed={selectedIndex !== null && selectedIndex !== bar.index}
									onclick={() => toggleDay(bar.index)}
									onkeydown={(event) => onBarKeydown(event, bar.index)}
								>
									<!-- Full-height hit area, so an empty day is still selectable. -->
									<rect
										x={bar.x - 1}
										y="0"
										width={bar.width + 2}
										height={CHART_HEIGHT}
										fill="transparent"
										class="recap-hit"
									/>
									{#each bar.segments as segment (segment.key)}
										<rect
											x={bar.x}
											y={segment.y}
											width={bar.width}
											height={segment.height}
											style="fill: var(--lv-recap-{segment.key})"
										/>
									{/each}
								</g>
							{/each}
						</svg>
					</div>
				{/key}
				<p class="min-h-5 text-xs" aria-live="polite">
					{#if selectedDay}
						<span class="font-semibold">{formatDay(selectedDay.date)}</span>
						<span class="text-muted-foreground">
							· {SERIES.map(
								(series) => `${selectedDay[series.key]} ${series.label.toLowerCase()}`
							).join(' · ')}
						</span>
					{:else}
						<span class="text-muted-foreground">Tap a day to see its breakdown.</span>
					{/if}
				</p>
				<ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
					{#each SERIES as series (series.key)}
						<li class="flex items-center gap-1.5">
							<span
								class="size-2.5 rounded-sm"
								style="background: var(--lv-recap-{series.key})"
								aria-hidden="true"
							></span>
							<span>{series.label}</span>
							<span class="text-muted-foreground tabular-nums">{recap.totals[series.key]}</span>
						</li>
					{/each}
				</ul>
			</section>

			<section class="flex flex-col gap-2" aria-labelledby="recap-kinds-heading">
				<h3 id="recap-kinds-heading" class="text-sm font-semibold">What you saved</h3>
				<ul class="grid grid-cols-4 gap-2 text-center">
					{#each KINDS as kind (kind.key)}
						<li class="border-border/70 rounded-lg border px-2 py-2">
							<p class="text-base font-semibold tabular-nums">{recap.kinds[kind.key]}</p>
							<p class="text-muted-foreground text-[11px]">{kind.label}</p>
						</li>
					{/each}
				</ul>
			</section>

			{#if recap.highlights.length > 0}
				<section class="flex flex-col gap-2" aria-labelledby="recap-highlights-heading">
					<h3 id="recap-highlights-heading" class="text-sm font-semibold">Highlights</h3>
					<ul class="flex flex-col gap-1.5">
						{#each recap.highlights as highlight (`${highlight.kind}:${highlight.refId}`)}
							<li>
								{#if highlightIsMemory(highlight)}
									<a
										href={resolve(`memories?memory=${encodeURIComponent(highlight.refId)}`)}
										class="hover:bg-muted/40 flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5"
									>
										<span class="min-w-0">
											<span class="text-muted-foreground block text-[11px]"
												>{highlightLabel(highlight.kind)}</span
											>
											<span class="line-clamp-2 text-sm">{highlight.title}</span>
										</span>
										<span class="text-muted-foreground shrink-0 text-xs"
											>{highlightDate(highlight.date)}</span
										>
									</a>
								{:else}
									<div class="flex items-baseline justify-between gap-3 px-2 py-1.5">
										<span class="min-w-0">
											<span class="text-muted-foreground block text-[11px]"
												>{highlightLabel(highlight.kind)}</span
											>
											<span class="line-clamp-2 text-sm">{highlight.title}</span>
										</span>
										<span class="text-muted-foreground shrink-0 text-xs"
											>{highlightDate(highlight.date)}</span
										>
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<p class="text-muted-foreground text-xs">
				Active {plural(recap.totals.activeDays, 'day', 'days')} of {recap.daily.length} · {recap
					.totals.streakDays}-day streak
			</p>

			<Button class="gap-1.5" disabled={sharing} onclick={() => void share()}>
				<Share2 class="size-4" aria-hidden="true" />
				{sharing ? 'Preparing…' : 'Share recap'}
			</Button>
		{:else if loading}
			<div class="flex flex-col gap-2" aria-busy="true" aria-label="Loading recap">
				<div class="bg-muted h-4 w-40 animate-pulse rounded"></div>
				<div class="grid grid-cols-2 gap-2">
					{#each [0, 1, 2, 3] as index (index)}
						<div class="bg-muted h-20 animate-pulse rounded-lg"></div>
					{/each}
				</div>
				<div class="bg-muted h-36 animate-pulse rounded-lg"></div>
			</div>
		{:else if loadError}
			<div class="flex flex-col items-start gap-2">
				<p class="text-destructive text-sm">{loadError}</p>
				<Button variant="outline" size="sm" onclick={() => void load(range)}>Try again</Button>
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<style>
	.recap-bar {
		transition: opacity var(--lv-motion-fast) ease;
	}
	.recap-bar.dimmed {
		opacity: 0.35;
	}
	.recap-bar:focus-visible .recap-hit {
		fill: color-mix(in srgb, var(--ring) 18%, transparent);
	}
	.recap-bar:hover .recap-hit {
		fill: color-mix(in srgb, currentColor 6%, transparent);
	}
	@media (prefers-reduced-motion: reduce) {
		.recap-bar {
			transition: none;
		}
	}
</style>
