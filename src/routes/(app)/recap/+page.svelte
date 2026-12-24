<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Sparkles } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import RecapStory from '#lib/period-recap/RecapStory.svelte';
	import {
		currentRequest,
		memoriesTotal,
		periodName,
		previousRequest,
		unavailableCopy,
		type RecapPeriodKind,
		type RecapRequest
	} from '#lib/period-recap/period-recap.js';
	import { PeriodRecapViewModel } from '#lib/period-recap/period-recap-view-model.svelte.js';

	const vm = new PeriodRecapViewModel();
	let playing = $state(false);

	const now = new Date();
	const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];
	const months = [
		'January',
		'February',
		'March',
		'April',
		'May',
		'June',
		'July',
		'August',
		'September',
		'October',
		'November',
		'December'
	];

	/** `?period=month&year=2026&month=3`, else this year. */
	function requestFromURL(params: { get(name: string): string | null }): RecapRequest {
		const period: RecapPeriodKind = params.get('period') === 'month' ? 'month' : 'year';
		const fallback = currentRequest(period, now);
		const year = Number(params.get('year')) || fallback.year;
		if (period === 'year') return { period, year };
		const month = Number(params.get('month'));
		return { period, year, month: month >= 1 && month <= 12 ? month : fallback.month };
	}

	function choose(request: RecapRequest) {
		playing = false;
		void vm.load(request);
	}

	function choosePeriod(period: RecapPeriodKind) {
		if (period === vm.request.period) return;
		choose(currentRequest(period, now));
	}

	const recap = $derived(vm.recap);
	const previous = $derived(previousRequest(vm.request));

	onMount(() => {
		void vm.load(requestFromURL(page.url.searchParams));
	});
</script>

<svelte:head>
	<title>Recap · LuminaVault</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
	<PageHeader
		title="Recap"
		description="Your year and your month in Lumina, played like a story."
	/>

	<div class="flex flex-wrap items-center gap-3">
		<div class="bg-muted inline-flex rounded-full p-1" role="group" aria-label="Recap period">
			{#each ['year', 'month'] as const as period (period)}
				<button
					type="button"
					class="rounded-full px-4 py-1.5 text-sm font-semibold capitalize transition-colors"
					class:bg-background={vm.request.period === period}
					class:shadow-sm={vm.request.period === period}
					aria-pressed={vm.request.period === period}
					onclick={() => choosePeriod(period)}
				>
					{period}
				</button>
			{/each}
		</div>
		<label class="flex items-center gap-2 text-sm">
			<span class="text-muted-foreground">Year</span>
			<select
				class="border-input bg-background rounded-md border px-2 py-1.5"
				value={vm.request.year}
				onchange={(e) => choose({ ...vm.request, year: Number(e.currentTarget.value) })}
			>
				{#each years as year (year)}
					<option value={year}>{year}</option>
				{/each}
			</select>
		</label>
		{#if vm.request.period === 'month'}
			<label class="flex items-center gap-2 text-sm">
				<span class="text-muted-foreground">Month</span>
				<select
					class="border-input bg-background rounded-md border px-2 py-1.5"
					value={vm.request.month}
					onchange={(e) => choose({ ...vm.request, month: Number(e.currentTarget.value) })}
				>
					{#each months as name, i (name)}
						<option value={i + 1}>{name}</option>
					{/each}
				</select>
			</label>
		{/if}
	</div>

	<StatePanel loading={vm.loading} error={vm.error} onRetry={() => void vm.load()}>
		{#if recap}
			{#if recap.available}
				<section
					class="cover relative overflow-hidden rounded-2xl border p-8"
					data-testid="recap-cover"
				>
					<p class="text-muted-foreground text-sm font-semibold tracking-widest uppercase">
						{recap.isComplete ? 'In review' : 'So far'}
					</p>
					<h2 class="mt-2 text-5xl font-extrabold tracking-tight">{periodName(recap)}</h2>
					<dl class="mt-6 grid grid-cols-3 gap-4">
						<div>
							<dt class="text-muted-foreground text-xs uppercase">Memories</dt>
							<dd class="text-2xl font-bold">{memoriesTotal(recap)}</dd>
						</div>
						<div>
							<dt class="text-muted-foreground text-xs uppercase">Questions</dt>
							<dd class="text-2xl font-bold">{recap.chats?.messagesSent ?? 0}</dd>
						</div>
						<div>
							<dt class="text-muted-foreground text-xs uppercase">Longest streak</dt>
							<dd class="text-2xl font-bold">{recap.streak?.longestDays ?? 0}d</dd>
						</div>
					</dl>
					<Button class="mt-8 gap-2" size="lg" onclick={() => (playing = true)}>
						<Sparkles class="size-4" />
						Play your recap
					</Button>
				</section>
			{:else}
				<section class="rounded-2xl border p-8" data-testid="recap-unavailable">
					<h2 class="text-xl font-semibold">No recap for {periodName(recap)} yet</h2>
					<p class="text-muted-foreground mt-2">
						{unavailableCopy(recap.unavailableReason, recap)}
					</p>
					{#if recap.unavailableReason !== 'beforeAccount'}
						<Button variant="outline" class="mt-6" onclick={() => choose(previous)}>
							See {periodName(previous)}
						</Button>
					{/if}
				</section>
			{/if}
		{/if}
	</StatePanel>
</div>

{#if playing && recap?.available}
	<RecapStory {recap} onClose={() => (playing = false)} />
{/if}

<style>
	.cover {
		background:
			radial-gradient(60% 80% at 0% 0%, rgb(var(--lv-primary-rgb) / 0.25), transparent 70%),
			radial-gradient(60% 80% at 100% 100%, rgb(var(--lv-accent-rgb) / 0.2), transparent 70%);
	}
</style>
