<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { workflowStore } from '$lib/workflows/workflow-store.svelte';
	import {
		Activity,
		Check,
		CircleDollarSign,
		Clock3,
		GitBranch,
		Library,
		Play,
		Plus,
		ShieldCheck,
		Sparkles,
		X,
		Zap
	} from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	onMount(() => void workflowStore.load());

	const money = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;
	const percent = (spent: number, limit: number) =>
		limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;

	async function createWorkflow() {
		const created = await workflowStore.create();
		await goto(`/workflows/${created.workflow.id}`);
	}

	async function useTemplate(templateID: string) {
		try {
			const created = await workflowStore.instantiateTemplate(templateID);
			await goto(`/workflows/${created.workflow.id}`);
		} catch {
			toast.error('Upgrade to Pro or Ultimate to build from this template.');
		}
	}

	async function runTemplate(templateID: string) {
		try {
			const run = await workflowStore.runTemplate(templateID);
			await goto(`/studio/runs/${run.id}`);
		} catch {
			toast.error('This execution is not available on your current plan.');
		}
	}
</script>

<div class="mx-auto flex max-w-[92rem] flex-col gap-7 pb-14">
	<header
		class="relative overflow-hidden rounded-3xl border border-primary/25 bg-card/55 p-6 md:p-8"
	>
		<div
			class="pointer-events-none absolute -right-24 -top-36 size-96 rounded-full bg-primary/15 blur-3xl"
		></div>
		<div class="relative flex flex-wrap items-end justify-between gap-5">
			<div class="max-w-3xl">
				<div
					class="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-primary"
				>
					<Sparkles class="size-4" />Cerberus Studio
				</div>
				<h1 class="text-3xl font-semibold tracking-tight md:text-4xl lv-display">
					Orchestrate the work, not just the chat.
				</h1>
				<p class="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
					Design durable multi-model workflows, route each step, and watch outputs, approvals, cost,
					and provenance arrive live.
				</p>
			</div>
			<Button
				class="gap-2"
				disabled={workflowStore.limits?.canAuthor === false}
				onclick={() => void createWorkflow()}
			>
				<Plus class="size-4" />New workflow
			</Button>
		</div>
	</header>

	{#if workflowStore.loading}
		<p class="text-muted-foreground">Loading Cerberus Studio…</p>
	{:else if workflowStore.error}
		<p class="text-destructive" role="alert">{workflowStore.error}</p>
	{:else}
		{#if workflowStore.limits}
			<section class="grid gap-3 md:grid-cols-2 xl:grid-cols-4" aria-label="Execution limits">
				<div class="rounded-2xl border border-border bg-card/45 p-4">
					<div class="flex items-center justify-between text-muted-foreground">
						<span class="text-xs uppercase tracking-wide">Plan</span><ShieldCheck class="size-4" />
					</div>
					<p class="mt-3 text-xl font-semibold capitalize">{workflowStore.limits.tier}</p>
					<p class="mt-1 text-xs text-muted-foreground">
						{workflowStore.limits.activeRuns} of {workflowStore.limits.activeRunLimit} active runs
					</p>
				</div>
				<div class="rounded-2xl border border-border bg-card/45 p-4">
					<div class="flex items-center justify-between text-muted-foreground">
						<span class="text-xs uppercase tracking-wide">Per run</span><Zap class="size-4" />
					</div>
					<p class="mt-3 text-xl font-semibold">
						{money(workflowStore.limits.perRunLimitUsdMicros)}
					</p>
					<p class="mt-1 text-xs text-muted-foreground">Managed inference hard stop</p>
				</div>
				<div class="rounded-2xl border border-border bg-card/45 p-4">
					<div class="flex items-center justify-between text-muted-foreground">
						<span class="text-xs uppercase tracking-wide">Today</span><CircleDollarSign
							class="size-4"
						/>
					</div>
					<p class="mt-3 text-xl font-semibold">
						{money(workflowStore.limits.dailySpentUsdMicros)}
						<span class="text-sm font-normal text-muted-foreground"
							>/ {money(workflowStore.limits.dailyLimitUsdMicros)}</span
						>
					</p>
					<div class="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
						<div
							class="h-full rounded-full bg-primary"
							style={`width: ${percent(workflowStore.limits.dailySpentUsdMicros, workflowStore.limits.dailyLimitUsdMicros)}%`}
						></div>
					</div>
				</div>
				<div class="rounded-2xl border border-border bg-card/45 p-4">
					<div class="flex items-center justify-between text-muted-foreground">
						<span class="text-xs uppercase tracking-wide">Routing</span><Activity class="size-4" />
					</div>
					<p class="mt-3 text-sm font-semibold">
						{workflowStore.limits.managedInferenceAvailable
							? 'Managed pool ready'
							: 'Managed pool paused'}
					</p>
					<p class="mt-1 text-xs text-muted-foreground">
						{workflowStore.limits.freeFallbackActive
							? 'Free OpenRouter fallback active'
							: `Schedules ≥ ${workflowStore.limits.minimumScheduleMinutes} min`}
					</p>
				</div>
			</section>
		{/if}

		{#if workflowStore.limits?.canAuthor === false}
			<section class="rounded-2xl border border-primary/35 bg-primary/5 p-5">
				<h2 class="font-semibold">Explore the orchestration library</h2>
				<p class="mt-1 text-sm text-muted-foreground">
					Your plan can browse templates and history. Pro or Ultimate unlocks authoring and
					execution.
				</p>
			</section>
		{/if}

		{#if workflowStore.approvals.length}
			<section
				class="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-5"
				aria-labelledby="approval-title"
			>
				<h2 id="approval-title" class="font-semibold">Waiting for you</h2>
				<div class="mt-3 grid gap-3 lg:grid-cols-2">
					{#each workflowStore.approvals as approval (approval.id)}
						<div class="rounded-xl border border-border bg-card/70 p-4">
							<p class="font-medium">{approval.title}</p>
							<p class="mt-1 text-sm text-muted-foreground">
								{approval.workflowName}{approval.message ? ` · ${approval.message}` : ''}
							</p>
							<div class="mt-3 flex gap-2">
								<Button
									size="sm"
									class="gap-1"
									onclick={() => void workflowStore.decide(approval.id, true)}
									><Check class="size-4" />Approve</Button
								>
								<Button
									size="sm"
									variant="outline"
									class="gap-1"
									onclick={() => void workflowStore.decide(approval.id, false)}
									><X class="size-4" />Reject</Button
								>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		<section>
			<div class="mb-3 flex items-center gap-2">
				<Library class="size-4 text-primary" />
				<h2 class="font-semibold">Curated starting points</h2>
			</div>
			<div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
				{#each workflowStore.templates as template (template.id)}
					<article class="flex min-h-52 flex-col rounded-2xl border border-border bg-card/45 p-5">
						<span
							class="w-fit rounded-full bg-primary/10 px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-primary"
							>{template.category}</span
						>
						<h3 class="mt-4 font-semibold">{template.name}</h3>
						<p class="mt-2 flex-1 text-sm leading-5 text-muted-foreground">
							{template.descriptionText}
						</p>
						<div class="mt-4 flex gap-2">
							<Button size="sm" variant="outline" onclick={() => void useTemplate(template.id)}
								>Customize</Button
							>
							<Button size="sm" class="gap-1" onclick={() => void runTemplate(template.id)}
								><Play class="size-3.5" />Run</Button
							>
						</div>
					</article>
				{/each}
			</div>
		</section>

		<section>
			<div class="mb-3 flex items-center gap-2">
				<GitBranch class="size-4 text-primary" />
				<h2 class="font-semibold">Your workflows</h2>
			</div>
			{#if workflowStore.workflows.length === 0}
				<div
					class="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground"
				>
					Start from a curated template or create a blank workflow.
				</div>
			{:else}
				<div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
					{#each workflowStore.workflows as workflow (workflow.id)}
						<a
							href={`/workflows/${workflow.id}`}
							class="rounded-2xl border border-border bg-card/45 p-5 transition-colors hover:border-primary/50"
						>
							<div class="flex items-start justify-between gap-3">
								<h3 class="font-semibold">{workflow.name}</h3>
								<span class="rounded-md bg-muted px-2 py-1 text-xs capitalize"
									>{workflow.trigger}</span
								>
							</div>
							<p class="mt-2 line-clamp-2 text-sm text-muted-foreground">
								{workflow.descriptionText ?? 'No description'}
							</p>
							<p class="mt-5 text-xs text-muted-foreground">
								v{workflow.publishedVersion ?? 'draft'}{workflow.lastRunStatus
									? ` · ${workflow.lastRunStatus}`
									: ''}
							</p>
						</a>
					{/each}
				</div>
			{/if}
		</section>

		{#if workflowStore.runs.length}
			<section>
				<div class="mb-3 flex items-center gap-2">
					<Clock3 class="size-4 text-primary" />
					<h2 class="font-semibold">Recent runs</h2>
				</div>
				<div class="overflow-hidden rounded-2xl border border-border">
					{#each workflowStore.runs.slice(0, 12) as run (run.id)}
						<a
							href={`/studio/runs/${run.id}`}
							class="flex items-center justify-between gap-4 border-b border-border bg-card/40 px-4 py-3 last:border-0 hover:bg-muted/40"
						>
							<div>
								<p class="text-sm font-medium">{run.workflowName}</p>
								<p class="text-xs text-muted-foreground">
									Version {run.version} · {new Date(run.createdAt).toLocaleString()}
								</p>
							</div>
							<span class="text-xs capitalize">{run.status}</span>
						</a>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>
