<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import {
		Activity,
		BrainCircuit,
		CircleDollarSign,
		Database,
		Gauge,
		Search,
		Sparkles
	} from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button';
	import {
		createAnalyticsViewModel,
		analyticsRecommendationDestination,
		type AnalyticsRange,
		type Recommendation
	} from '$lib/analytics/analytics-view-model.svelte';
	import { teamsStore } from '$lib/teams/teams.svelte';

	const vm = createAnalyticsViewModel();
	const ranges: { value: AnalyticsRange; label: string }[] = [
		{ value: '7d', label: '7 days' },
		{ value: '30d', label: '30 days' },
		{ value: '90d', label: '90 days' }
	];

	onMount(() => void vm.load());

	function money(micros: number): string {
		return (micros / 1_000_000).toLocaleString(undefined, {
			style: 'currency',
			currency: 'USD',
			maximumFractionDigits: 2
		});
	}

	function chartPoints(values: number[]): string {
		if (values.length < 2) return '';
		const high = Math.max(...values, 1);
		return values
			.map((value, index) => `${(index / (values.length - 1)) * 100},${36 - (value / high) * 32}`)
			.join(' ');
	}

	async function recommendationAction(item: Recommendation) {
		await vm.openedRecommendation(item);
		await goto(analyticsRecommendationDestination(item.deepLink));
	}
</script>

<svelte:head><title>Analytics · LuminaVault</title></svelte:head>

<div class="mx-auto flex max-w-7xl flex-col gap-6 pb-12">
	<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
		<div>
			<p class="text-primary text-xs font-semibold uppercase tracking-[0.22em]">
				Knowledge intelligence
			</p>
			<h1 class="mt-2 text-3xl font-semibold tracking-tight lv-display">
				How your brain is working.
			</h1>
			<p class="text-muted-foreground mt-2 max-w-2xl text-sm">
				Usage, memory quality, and model performance for {teamsStore.activeVault?.name ??
					'your vault'}.
			</p>
		</div>
		<div class="border-border bg-card/60 flex rounded-xl border p-1" aria-label="Analytics range">
			{#each ranges as range (range.value)}
				<button
					type="button"
					class="rounded-lg px-3 py-2 text-xs font-medium transition-colors {vm.range ===
					range.value
						? 'bg-primary text-primary-foreground'
						: 'text-muted-foreground hover:text-foreground'}"
					onclick={() => void vm.setRange(range.value)}>{range.label}</button
				>
			{/each}
		</div>
	</header>

	{#if vm.loading}
		<div class="border-border bg-card/40 grid min-h-80 place-items-center rounded-2xl border">
			<p class="text-muted-foreground text-sm">Calculating your intelligence signals…</p>
		</div>
	{:else if vm.error || !vm.overview}
		<div class="border-destructive/40 bg-destructive/5 rounded-2xl border p-8" role="alert">
			<p class="font-medium">Analytics unavailable</p>
			<p class="text-muted-foreground mt-1 text-sm">{vm.error}</p>
			<Button class="mt-4" variant="outline" onclick={() => void vm.load()}>Try again</Button>
		</div>
	{:else}
		{@const overview = vm.overview}
		<section class="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
			<div class="border-border bg-card/65 rounded-2xl border p-4">
				<Activity class="text-primary size-4" />
				<p class="mt-4 text-2xl font-semibold tabular-nums">{overview.summary.sessions}</p>
				<p class="text-muted-foreground text-xs">Sessions</p>
			</div>
			<div class="border-border bg-card/65 rounded-2xl border p-4">
				<Activity class="text-primary size-4" />
				<p class="mt-4 text-2xl font-semibold tabular-nums">{overview.summary.aiRequests}</p>
				<p class="text-muted-foreground text-xs">AI requests</p>
			</div>
			<div class="border-border bg-card/65 rounded-2xl border p-4">
				<Sparkles class="text-primary size-4" />
				<p class="mt-4 text-2xl font-semibold tabular-nums">
					{(overview.summary.tokensIn + overview.summary.tokensOut).toLocaleString()}
				</p>
				<p class="text-muted-foreground text-xs">Tokens used</p>
			</div>
			<div class="border-border bg-card/65 rounded-2xl border p-4">
				<Database class="text-primary size-4" />
				<p class="mt-4 text-2xl font-semibold tabular-nums">{overview.summary.captures}</p>
				<p class="text-muted-foreground text-xs">Memories captured</p>
			</div>
			<div class="border-border bg-card/65 rounded-2xl border p-4">
				<Search class="text-primary size-4" />
				<p class="mt-4 text-2xl font-semibold tabular-nums">{overview.summary.retrievals}</p>
				<p class="text-muted-foreground text-xs">Memory retrievals</p>
			</div>
			<div class="border-border bg-card/65 rounded-2xl border p-4">
				<CircleDollarSign class="text-primary size-4" />
				<p class="mt-4 text-2xl font-semibold tabular-nums">
					{money(overview.summary.estimatedCostUsdMicros)}
				</p>
				<p class="text-muted-foreground text-xs">Estimated cost</p>
			</div>
		</section>

		<div class="grid gap-5 lg:grid-cols-[0.9fr_1.4fr]">
			<section class="border-border bg-card/55 rounded-2xl border p-5">
				<div class="flex items-end justify-between">
					<div>
						<p class="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
							Memory health
						</p>
						<p class="mt-2 text-5xl font-semibold tabular-nums">
							{overview.memoryHealth.score}<span class="text-muted-foreground text-base">
								/ 100</span
							>
						</p>
					</div>
					<BrainCircuit class="text-primary size-8" />
				</div>
				<div class="mt-6 space-y-4">
					{#each overview.memoryHealth.components as component (component.key)}
						<div>
							<div class="mb-1 flex justify-between text-xs">
								<span>{component.title}</span><span class="tabular-nums"
									>{component.score}% · {component.weight}% weight</span
								>
							</div>
							<div class="bg-muted h-2 overflow-hidden rounded-full">
								<div
									class="bg-primary h-full rounded-full"
									style={`width:${component.score}%`}
								></div>
							</div>
						</div>
					{/each}
				</div>
				<p class="text-muted-foreground mt-5 text-xs leading-relaxed">
					Health is a transparent weighted score: freshness 35%, engagement 25%, organization 20%,
					and review readiness 20%. Freshness decays with a 30-day half-life; engagement rewards
					useful retrievals; organization reflects tags and filing; review readiness rewards
					recently reviewed, approved knowledge.
				</p>
				<div class="text-muted-foreground mt-6 grid grid-cols-2 gap-3 text-xs">
					<p>
						<strong class="text-foreground block text-lg">{overview.memoryHealth.staleCount}</strong
						>overdue review
					</p>
					<p>
						<strong class="text-foreground block text-lg"
							>{overview.memoryHealth.unorganizedCount}</strong
						>unorganized
					</p>
					<p>
						<strong class="text-foreground block text-lg"
							>{overview.memoryHealth.neverRetrievedCount}</strong
						>never retrieved
					</p>
					<p>
						<strong class="text-foreground block text-lg"
							>{overview.memoryHealth.pendingReviewCount}</strong
						>pending approval
					</p>
				</div>
			</section>

			<section class="border-border bg-card/55 rounded-2xl border p-5">
				<div class="flex items-center justify-between">
					<div>
						<h2 class="font-semibold">Activity trend</h2>
						<p class="text-muted-foreground text-xs">
							Daily token volume across the selected range
						</p>
					</div>
					<Gauge class="text-primary size-5" />
				</div>
				{#if overview.daily.some((point) => point.tokens > 0)}
					<svg
						class="mt-6 h-52 w-full overflow-visible"
						viewBox="0 0 100 40"
						preserveAspectRatio="none"
						role="img"
						aria-label="Daily token usage trend"
						><defs
							><linearGradient id="analytics-area" x1="0" y1="0" x2="0" y2="1"
								><stop offset="0" stop-color="currentColor" stop-opacity="0.3" /><stop
									offset="1"
									stop-color="currentColor"
									stop-opacity="0"
								/></linearGradient
							></defs
						><polyline
							points={chartPoints(overview.daily.map((point) => point.tokens))}
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							vector-effect="non-scaling-stroke"
							class="text-primary"
						/></svg
					>
				{:else}<div
						class="text-muted-foreground mt-6 grid h-52 place-items-center rounded-xl border border-dashed text-sm"
					>
						Usage trends will appear after your first AI run.
					</div>{/if}
			</section>
		</div>

		{#if overview.recommendations.length > 0}
			<section>
				<div class="mb-3 flex items-center gap-2">
					<Sparkles class="text-primary size-4" />
					<h2 class="font-semibold">Recommended next</h2>
				</div>
				<div class="grid gap-3 lg:grid-cols-2">
					{#each overview.recommendations as item (item.id)}<article
							class="border-border bg-card/55 rounded-2xl border p-5"
						>
							<p
								class="text-xs font-semibold uppercase tracking-wider {item.severity === 'important'
									? 'text-destructive'
									: 'text-primary'}"
							>
								{item.severity}
							</p>
							<h3 class="mt-2 font-semibold">{item.title}</h3>
							<p class="text-muted-foreground mt-1 text-sm">{item.detail}</p>
							<div class="mt-4 flex items-center gap-2">
								<Button size="sm" onclick={() => void recommendationAction(item)}
									>{item.actionTitle}</Button
								><Button
									size="sm"
									variant="ghost"
									onclick={() => void vm.setRecommendation(item, 'snooze30')}>Snooze 30d</Button
								><Button
									size="sm"
									variant="ghost"
									onclick={() => void vm.setRecommendation(item, 'dismiss')}>Dismiss</Button
								>
							</div>
						</article>{/each}
				</div>
			</section>
		{/if}

		<section id="models" class="border-border bg-card/55 overflow-hidden rounded-2xl border">
			<div class="p-5">
				<h2 class="font-semibold">Model effectiveness</h2>
				<p class="text-muted-foreground text-xs">
					Operational performance only; no automated quality judging.
				</p>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full min-w-[48rem] text-left text-sm">
					<thead class="bg-muted/35 text-muted-foreground text-xs"
						><tr
							><th class="px-5 py-3">Model</th><th class="px-3 py-3">Requests</th><th
								class="px-3 py-3">Success</th
							><th class="px-3 py-3">Fallback</th><th class="px-3 py-3">Helpful</th><th
								class="px-3 py-3">Avg / p95 latency</th
							><th class="px-5 py-3 text-right">Cost</th></tr
						></thead
					><tbody
						>{#each vm.models as model (`${model.provider}:${model.model}`)}<tr
								class="border-border border-t"
								><td class="px-5 py-3"
									><strong>{model.model}</strong><span class="text-muted-foreground block text-xs"
										>{model.provider}</span
									></td
								><td class="px-3 py-3 tabular-nums">{model.requests}</td><td
									class="px-3 py-3 tabular-nums">{Math.round(model.successRate * 100)}%</td
								><td class="px-3 py-3 tabular-nums">{Math.round(model.fallbackRate * 100)}%</td><td
									class="px-3 py-3"
									>{#if vm.ratedModelKeys.includes(`${model.provider}:${model.model}`)}<span
											class="text-muted-foreground text-xs">Rated</span
										>{:else}<div class="flex gap-1">
											<Button
												size="sm"
												variant="outline"
												aria-label={`Mark ${model.model} as helpful`}
												onclick={() => void vm.rateModel(model, 'positive')}>Yes</Button
											><Button
												size="sm"
												variant="ghost"
												aria-label={`Mark ${model.model} as not helpful`}
												onclick={() => void vm.rateModel(model, 'negative')}>No</Button
											>
										</div>{/if}{#if model.satisfactionRate != null}<span
											class="text-muted-foreground mt-1 block text-xs tabular-nums"
											>{Math.round(model.satisfactionRate * 100)}% positive · {(model.positiveFeedback ??
												0) + (model.negativeFeedback ?? 0)} ratings</span
										>{/if}</td
								><td class="px-3 py-3 tabular-nums"
									>{model.averageLatencyMs} / {model.p95LatencyMs} ms</td
								><td class="px-5 py-3 text-right tabular-nums"
									>{money(model.estimatedCostUsdMicros)}</td
								></tr
							>{:else}<tr
								><td colspan="7" class="text-muted-foreground px-5 py-8 text-center"
									>No attributed model runs in this range.</td
								></tr
							>{/each}</tbody
					>
				</table>
			</div>
		</section>

		{#if vm.team}
			<section class="border-border bg-card/55 rounded-2xl border p-5">
				<h2 class="font-semibold">Team activity</h2>
				<p class="text-muted-foreground text-xs">
					Selected shared vault · individual detail is admin-only.
				</p>
				{#if vm.team.members}<div class="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
						{#each vm.team.members as member (member.id)}<article
								class="border-border rounded-xl border p-4"
							>
								<p class="font-medium">{member.displayName}</p>
								<div class="text-muted-foreground mt-3 grid grid-cols-2 gap-2 text-xs">
									<p>
										<strong class="text-foreground block text-base">{member.captures}</strong
										>captures
									</p>
									<p>
										<strong class="text-foreground block text-base">{member.retrievals}</strong
										>retrievals
									</p>
									<p>
										<strong class="text-foreground block text-base">{member.aiRequests}</strong>AI
										requests
									</p>
									<p>
										<strong class="text-foreground block text-base"
											>{money(member.estimatedCostUsdMicros)}</strong
										>cost
									</p>
								</div>
							</article>{/each}
					</div>{:else}<p class="text-muted-foreground mt-4 text-sm">
						Aggregate team analytics are visible. Member detail is restricted to vault
						administrators.
					</p>{/if}
			</section>
		{/if}
	{/if}
</div>
