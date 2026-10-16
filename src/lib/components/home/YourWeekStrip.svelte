<script lang="ts">
	/**
	 * "Your week": one row on Home that opens the recap.
	 *
	 * The row is a single button — a seven-bar sparkline and three numbers —
	 * because Home is capture and this must not grow into the dashboard. The
	 * dialog with the real chart, the 30-day view and sharing is a second
	 * dynamic import fetched on the first click, and this component is itself
	 * lazy-loaded by `/home`: the route node sits under a hard size budget
	 * (`e2e/bundle-budget.e2e.ts`).
	 *
	 * A failed load renders nothing. Home is not the place to explain a
	 * recap outage; the strip simply is not there today.
	 */
	import { onMount } from 'svelte';
	import { ChevronRight } from '@lucide/svelte';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { dayTotal, type MeRecap } from '#lib/recap/recap.js';
	import { session } from '#lib/stores/session.svelte.js';

	type RecapDialogComponent = typeof import('#lib/components/recap/RecapDialog.svelte').default;

	let recap = $state<MeRecap | null>(null);
	let failed = $state(false);
	let open = $state(false);
	let RecapDialog = $state<RecapDialogComponent | null>(null);

	onMount(() => {
		session.api
			.request<MeRecap>(parityEndpoints.recap('7d'))
			.then((value) => (recap = value))
			.catch(() => (failed = true));
	});

	const sparkMax = $derived(Math.max(1, ...(recap?.daily ?? []).map(dayTotal)));

	async function openRecap() {
		if (!RecapDialog) {
			RecapDialog = (await import('#lib/components/recap/RecapDialog.svelte')).default;
		}
		open = true;
	}
</script>

{#if !failed}
	{#if recap}
		<button
			type="button"
			class="lv-glass-card hover:border-primary/40 focus-visible:ring-ring flex w-full items-center gap-4 rounded-2xl px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
			aria-label="Your week: {recap.totals.captures} captures, {recap.totals
				.learned} learned, {recap.totals.streakDays}-day streak. Open recap"
			onclick={() => void openRecap()}
		>
			<span class="flex shrink-0 flex-col gap-1.5">
				<span class="lv-kicker">Your week</span>
				<svg
					class="text-primary h-5 w-16"
					viewBox="0 0 {recap.daily.length * 9} 20"
					preserveAspectRatio="none"
					aria-hidden="true"
				>
					{#each recap.daily as day, index (day.date)}
						{@const total = dayTotal(day)}
						{@const height = total === 0 ? 1.5 : Math.max(3, (total / sparkMax) * 20)}
						<rect
							x={index * 9}
							y={20 - height}
							width="6"
							{height}
							rx="1.5"
							fill="currentColor"
							fill-opacity={total === 0 ? 0.25 : 0.9}
						/>
					{/each}
				</svg>
			</span>
			<span class="grid flex-1 grid-cols-3 gap-2">
				{#each [{ label: 'Captures', value: recap.totals.captures }, { label: 'Learned', value: recap.totals.learned }, { label: 'Streak', value: `${recap.totals.streakDays}d` }] as figure (figure.label)}
					<span class="flex flex-col">
						<span class="text-muted-foreground text-[11px]">{figure.label}</span>
						<span class="text-lg font-semibold tabular-nums">{figure.value}</span>
					</span>
				{/each}
			</span>
			<ChevronRight class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
		</button>
	{:else}
		<div class="bg-muted h-[68px] animate-pulse rounded-2xl" aria-hidden="true"></div>
	{/if}
{/if}

{#if RecapDialog && recap}
	<RecapDialog bind:open initial={recap} api={session.api} />
{/if}
