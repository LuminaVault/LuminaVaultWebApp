<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { createRouterViewModel } from '#lib/router/router-view-model.svelte.js';
	import { ROUTING_POLICIES, type RouterProfileDTO } from '#lib/router/types.js';
	import { SHIPPED } from '#lib/shipped-features.js';
	import {
		Activity,
		ArrowRight,
		BrainCircuit,
		CircleDollarSign,
		Gauge,
		GitBranch,
		Plus,
		Sparkles,
		Trash2
	} from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	const vm = createRouterViewModel();

	onMount(() => void vm.load());

	function dollars(micros?: number): string {
		return ((micros ?? 0) / 1_000_000).toLocaleString(undefined, {
			style: 'currency',
			currency: 'USD',
			maximumFractionDigits: 2
		});
	}

	async function save() {
		if (await vm.save()) toast.success('Cerberus profile saved.');
	}

	function routeSummary(profile: RouterProfileDTO): string {
		return profile.defaultAction.routes
			.map((route) => `${route.provider}/${route.model}`)
			.join(' → ');
	}
</script>

<div class="flex flex-col gap-6 pb-12">
	<header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
		<div>
			<p class="text-muted-foreground max-w-2xl text-sm">
				Route by task, quality, cost, and latency. Profiles cascade from Jobs to Spaces to your
				default.
			</p>
		</div>
		<div class="flex gap-2">
			<Button
				variant="outline"
				disabled={!vm.selected || vm.selected.id === vm.defaultProfileID}
				onclick={() => void vm.makeDefault()}
			>
				Make default
			</Button>
			<Button disabled={!vm.dirty || vm.saving} onclick={() => void save()}>
				{vm.saving ? 'Saving…' : 'Save profile'}
			</Button>
		</div>
	</header>

	{#if vm.loading}
		<p class="text-muted-foreground text-sm">Waking Cerberus…</p>
	{:else if vm.error && vm.profiles.length === 0}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{:else}
		{#if vm.dashboard}
			<section class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<div class="border-border bg-card/65 rounded-2xl border p-4">
					<Activity class="text-primary size-4" />
					<p class="mt-4 text-2xl font-semibold tabular-nums">{vm.dashboard.requests}</p>
					<p class="text-muted-foreground text-xs">Requests this month</p>
				</div>
				<div class="border-border bg-card/65 rounded-2xl border p-4">
					<CircleDollarSign class="text-primary size-4" />
					<p class="mt-4 text-2xl font-semibold tabular-nums">
						{dollars(vm.dashboard.estimatedCostUsdMicros)}
					</p>
					<p class="text-muted-foreground text-xs">Estimated cost</p>
				</div>
				<div class="border-border bg-card/65 rounded-2xl border p-4">
					<Gauge class="text-primary size-4" />
					<p class="mt-4 text-2xl font-semibold tabular-nums">
						{vm.dashboard.averageLatencyMs} ms
					</p>
					<p class="text-muted-foreground text-xs">Average latency</p>
				</div>
				<div class="border-border bg-card/65 rounded-2xl border p-4">
					<GitBranch class="text-primary size-4" />
					<p class="mt-4 text-2xl font-semibold tabular-nums">{vm.dashboard.fallbackCount}</p>
					<p class="text-muted-foreground text-xs">Automatic fallbacks</p>
				</div>
			</section>
		{/if}

		<div class="grid min-h-[38rem] gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
			<aside class="border-border bg-card/50 rounded-2xl border p-3">
				<p class="text-muted-foreground px-2 pb-2 text-xs font-semibold uppercase tracking-wider">
					Profiles
				</p>
				<div class="flex flex-col gap-1">
					{#each vm.profiles as profile (profile.id)}
						<button
							type="button"
							class="rounded-xl px-3 py-3 text-left transition-colors {vm.selectedProfileID ===
							profile.id
								? 'bg-primary/10 text-primary'
								: 'hover:bg-muted/60'}"
							onclick={() => vm.selectProfile(profile.id)}
						>
							<span class="block text-sm font-medium">{profile.name}</span>
							<span class="text-muted-foreground text-xs"
								>{profile.mode}{profile.id === vm.defaultProfileID ? ' · default' : ''}</span
							>
						</button>
					{/each}
				</div>
			</aside>

			{#if vm.selected}
				{@const profile = vm.selected}
				<div class="flex min-w-0 flex-col gap-5">
					<section class="border-border bg-card/50 rounded-2xl border p-5">
						<div class="flex items-center gap-3">
							<Sparkles class="text-primary size-5" />
							<div>
								<h2 class="font-semibold">Routing policy</h2>
								<p class="text-muted-foreground text-xs">
									How Cerberus decides which model handles each request.
								</p>
							</div>
						</div>
						{#if !vm.isAutoRoutingAvailable}
							<p class="text-muted-foreground mt-3 text-xs">
								Auto (Smart) needs an OpenRouter key — switch to Managed, or in Settings →
								Intelligence make OpenRouter your provider and add its key.
							</p>
						{/if}
						<div
							class="mt-4 grid gap-2 md:grid-cols-2"
							role="radiogroup"
							aria-label="Routing policy"
						>
							{#each ROUTING_POLICIES.filter((p) => p.id !== 'autoSmart' || vm.isAutoRoutingAvailable) as policy (policy.id)}
								{@const active = (profile.routingPolicy ?? 'autoSmart') === policy.id}
								<button
									type="button"
									role="radio"
									aria-checked={active}
									class="rounded-xl border p-3 text-left transition-colors {active
										? 'border-primary bg-primary/10'
										: 'border-border hover:border-primary/40'}"
									onclick={() => vm.updatePolicy(policy.id)}
								>
									<span
										class="flex items-center gap-2 text-sm font-medium {active
											? 'text-primary'
											: ''}"
									>
										{policy.label}
										{#if policy.recommended}
											<span
												class="border-primary/40 text-primary rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
												>Recommended</span
											>
										{/if}
									</span>
									<span class="text-muted-foreground mt-1 block text-xs">{policy.description}</span>
								</button>
							{/each}
						</div>
					</section>

					<section class="border-border bg-card/50 rounded-2xl border p-5">
						<div class="flex items-center gap-3">
							<BrainCircuit class="text-primary size-5" />
							<div>
								<h2 class="font-semibold">Routing objective</h2>
								<p class="text-muted-foreground text-xs">Weights always total 100%.</p>
							</div>
						</div>
						<div class="mt-5 grid gap-5 md:grid-cols-3">
							<label class="text-sm"
								>Quality <span class="float-right tabular-nums">{profile.objective.quality}%</span
								><input
									class="accent-primary mt-2 w-full"
									type="range"
									min="0"
									max="100"
									step="5"
									value={profile.objective.quality}
									oninput={(event) =>
										vm.updateWeights('quality', Number(event.currentTarget.value))}
								/></label
							>
							<label class="text-sm"
								>Cost <span class="float-right tabular-nums">{profile.objective.cost}%</span><input
									class="accent-primary mt-2 w-full"
									type="range"
									min="0"
									max={100 - profile.objective.quality}
									step="5"
									value={profile.objective.cost}
									oninput={(event) => vm.updateWeights('cost', Number(event.currentTarget.value))}
								/></label
							>
							<div class="text-sm">
								Latency <span class="float-right tabular-nums">{profile.objective.latency}%</span>
								<div class="bg-muted mt-3 h-2 rounded-full">
									<div
										class="bg-primary h-2 rounded-full"
										style={`width:${profile.objective.latency}%`}
									></div>
								</div>
							</div>
						</div>
					</section>

					<section class="border-border bg-card/50 rounded-2xl border p-5">
						<h2 class="font-semibold">Monthly guardrails</h2>
						<div class="mt-4 grid gap-4 sm:grid-cols-2">
							<label class="text-sm"
								>Soft limit (USD)<Input
									class="mt-2"
									type="number"
									min="0"
									step="1"
									value={(profile.budget.softLimitUsdMicros ?? 0) / 1_000_000}
									oninput={(event) => vm.updateBudget('soft', Number(event.currentTarget.value))}
								/></label
							>
							<label class="text-sm"
								>Hard limit (USD)<Input
									class="mt-2"
									type="number"
									min="0"
									step="1"
									value={(profile.budget.hardLimitUsdMicros ?? 0) / 1_000_000}
									oninput={(event) => vm.updateBudget('hard', Number(event.currentTarget.value))}
								/></label
							>
						</div>
					</section>

					<!-- The server gives every rule of a managed profile the same single
					     route, so rules would change nothing there. -->
					{#if profile.mode !== 'managed'}
						<section class="border-border bg-card/50 rounded-2xl border p-5">
							<div class="flex items-center justify-between">
								<div>
									<h2 class="font-semibold">Visual rule flow</h2>
									<p class="text-muted-foreground text-xs">
										First matching rule wins; the default chain catches everything else.
									</p>
								</div>
								<Button variant="outline" size="sm" class="gap-1" onclick={() => vm.addRule()}
									><Plus class="size-3.5" />Add rule</Button
								>
							</div>
							<div class="mt-5 flex flex-col gap-3">
								{#each profile.rules as rule (rule.id)}
									<div
										class="border-border rounded-xl border p-4"
										role="group"
										aria-label={rule.name}
									>
										<div class="grid items-center gap-3 lg:grid-cols-[1fr_1fr_auto_auto]">
											<Input
												value={rule.name}
												aria-label="Rule name"
												oninput={(event) =>
													vm.updateRule(rule.id, { name: event.currentTarget.value })}
											/>
											<div class="grid grid-cols-2 gap-2">
												<select
													class="border-input bg-background rounded-lg border px-2 py-2 text-sm"
													value={rule.taskTypes[0]}
													onchange={(event) =>
														vm.updateRule(rule.id, {
															taskTypes: [event.currentTarget.value as never]
														})}
													>{#each vm.availableTasks() as task (task)}<option value={task}
															>{task}</option
														>{/each}</select
												><select
													class="border-input bg-background rounded-lg border px-2 py-2 text-sm"
													value={rule.surfaces[0]}
													onchange={(event) =>
														vm.updateRule(rule.id, {
															surfaces: [event.currentTarget.value as never]
														})}
													>{#each vm.availableSurfaces() as surface (surface)}<option
															value={surface}>{surface}</option
														>{/each}</select
												>
											</div>
											<select
												class="border-input bg-background rounded-lg border px-2 py-2 text-sm"
												value={rule.action.kind}
												onchange={(event) =>
													vm.updateRuleMode(
														rule.id,
														event.currentTarget.value as 'sequential' | 'ensemble'
													)}
											>
												<option value="sequential">Fallback chain</option>
												{#if SHIPPED.multiModelAnswers || rule.action.kind === 'ensemble'}
													<option value="ensemble">Parallel ensemble</option>
												{/if}
											</select>
											<Button
												variant="ghost"
												size="icon"
												aria-label={`Delete ${rule.name}`}
												onclick={() => vm.removeRule(rule.id)}><Trash2 class="size-4" /></Button
											>
										</div>
										{#if rule.action.kind === 'ensemble' && !SHIPPED.multiModelAnswers}
											<!-- The server refuses to save an ensemble rule today, so say why
											     instead of letting every save fail. -->
											<p class="text-muted-foreground mt-3 text-xs" role="note">
												Parallel ensembles aren't available yet. Switch this rule to Fallback chain
												to save changes to this profile.
											</p>
										{:else if rule.action.kind === 'ensemble'}
											<div class="mt-3 flex items-center gap-2">
												<span class="text-muted-foreground text-xs">Strategy</span><select
													class="border-input bg-background rounded-lg border px-2 py-1 text-xs"
													value={rule.action.parallelStrategy ?? 'consensus'}
													onchange={(event) =>
														vm.updateRuleStrategy(
															rule.id,
															event.currentTarget.value as
																| 'bestOfN'
																| 'debate'
																| 'consensus'
																| 'specialist'
														)}
													><option value="bestOfN">Best of N</option><option value="debate"
														>Debate</option
													><option value="consensus">Consensus</option><option value="specialist"
														>Specialists</option
													></select
												>
											</div>
										{/if}
										<div class="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
											{#each rule.action.routes as route, routeIndex (`${rule.id}-${routeIndex}`)}
												<div
													class="border-border bg-background/50 flex items-center gap-2 rounded-lg border p-2"
												>
													<select
														class="border-input bg-background min-w-0 flex-1 rounded-md border px-2 py-1 text-xs"
														value={`${route.provider}:${route.model}`}
														onchange={(event) => {
															const model = vm.catalog?.models.find(
																(candidate) =>
																	`${candidate.provider}:${candidate.model}` ===
																	event.currentTarget.value
															);
															if (model)
																vm.updateRuleRoute(
																	rule.id,
																	model.provider,
																	model.model,
																	routeIndex
																);
														}}
													>
														{#each vm.catalog?.models ?? [] as model (`${model.provider}:${model.model}`)}<option
																value={`${model.provider}:${model.model}`}
																>{model.displayName}</option
															>{/each}
													</select>
													{#if SHIPPED.multiModelAnswers && rule.action.kind === 'ensemble' && rule.action.routes.length > 2}<button
															type="button"
															class="text-muted-foreground hover:text-destructive"
															aria-label={`Remove ${route.model}`}
															onclick={() => vm.removeRuleWorker(rule.id, routeIndex)}
															><Trash2 class="size-3.5" /></button
														>{/if}
												</div>
											{/each}
											{#if SHIPPED.multiModelAnswers && rule.action.kind === 'ensemble' && rule.action.routes.length < 4}<button
													type="button"
													class="border-primary/25 text-primary rounded-lg border border-dashed p-2 text-xs"
													onclick={() => vm.addRuleWorker(rule.id)}>+ Add worker</button
												>{/if}
										</div>
									</div>
								{/each}
								<div
									class="border-primary/25 bg-primary/5 flex items-center gap-3 rounded-xl border border-dashed p-3 text-sm"
								>
									<GitBranch class="text-primary size-4" /><span>Default chain</span><ArrowRight
										class="text-muted-foreground size-4"
									/><span class="text-muted-foreground truncate">{routeSummary(profile)}</span>
								</div>
							</div>
						</section>
					{/if}
				</div>
			{/if}
		</div>
		{#if vm.error}<p class="text-destructive text-sm" role="alert">{vm.error}</p>{/if}
	{/if}
</div>
