<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { workflowStore } from '$lib/workflows/workflow-store.svelte';
	import { Check, Clock3, GitBranch, Play, Plus, X } from '@lucide/svelte';

	onMount(() => void workflowStore.load());
	async function createWorkflow() {
		const created = await workflowStore.create();
		await goto(`/workflows/${created.workflow.id}`);
	}
</script>

<div class="mx-auto flex max-w-7xl flex-col gap-6 pb-12">
	<header class="flex flex-wrap items-end justify-between gap-4">
		<div>
			<h1 class="text-3xl font-semibold tracking-tight lv-display">Workflows</h1>
			<p class="text-muted-foreground mt-2 text-sm">
				Build and run multi-step automations across Lumina's models, tools, and memory.
			</p>
		</div>
		<Button class="gap-2" onclick={() => void createWorkflow()}
			><Plus class="size-4" />New workflow</Button
		>
	</header>

	{#if workflowStore.approvals.length}
		<section
			class="border-primary/35 bg-primary/5 rounded-2xl border p-4"
			aria-labelledby="approval-title"
		>
			<h2 id="approval-title" class="font-semibold">Needs your approval</h2>
			<div class="mt-3 grid gap-3 lg:grid-cols-2">
				{#each workflowStore.approvals as approval (approval.id)}
					<div class="border-border bg-card/70 rounded-xl border p-4">
						<p class="font-medium">{approval.title}</p>
						<p class="text-muted-foreground text-sm">
							{approval.workflowName}{approval.message ? `: ${approval.message}` : ''}
						</p>
						<div class="mt-3 flex gap-2">
							<Button
								size="sm"
								class="gap-1"
								onclick={() => void workflowStore.decide(approval.id, true)}
								><Check class="size-4" />Approve</Button
							><Button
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

	{#if workflowStore.loading}<p class="text-muted-foreground">Loading workflows…</p>
	{:else if workflowStore.error}<p class="text-destructive" role="alert">{workflowStore.error}</p>
	{:else if workflowStore.workflows.length === 0}
		<div class="border-border bg-card/45 rounded-2xl border p-10 text-center">
			<GitBranch class="text-primary mx-auto size-8" />
			<h2 class="mt-4 font-semibold">No workflows yet</h2>
			<p class="text-muted-foreground mt-1 text-sm">
				Start with a trigger, then connect the work Lumina should do.
			</p>
		</div>
	{:else}
		<section class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
			{#each workflowStore.workflows as workflow (workflow.id)}
				<a
					href={`/workflows/${workflow.id}`}
					class="border-border bg-card/55 hover:border-primary/50 rounded-2xl border p-5 transition-colors"
				>
					<div class="flex items-start justify-between gap-3">
						<div>
							<h2 class="font-semibold">{workflow.name}</h2>
							<p class="text-muted-foreground mt-1 line-clamp-2 text-sm">
								{workflow.descriptionText ?? 'No description'}
							</p>
						</div>
						<span class="bg-muted rounded-lg px-2 py-1 text-xs capitalize">{workflow.trigger}</span>
					</div>
					<div class="text-muted-foreground mt-5 flex flex-wrap gap-3 text-xs">
						<span class="flex items-center gap-1"
							><GitBranch class="size-3.5" />v{workflow.publishedVersion ?? 'draft'}</span
						>{#if workflow.lastRunStatus}<span class="flex items-center gap-1"
								><Play class="size-3.5" />{workflow.lastRunStatus}</span
							>{/if}{#if workflow.lastRunAt}<span class="flex items-center gap-1"
								><Clock3 class="size-3.5" />{new Date(workflow.lastRunAt).toLocaleString()}</span
							>{/if}
					</div>
				</a>
			{/each}
		</section>
	{/if}

	{#if workflowStore.runs.length}<section>
			<h2 class="mb-3 font-semibold">Recent runs</h2>
			<div class="border-border overflow-hidden rounded-2xl border">
				{#each workflowStore.runs.slice(0, 10) as run (run.id)}<div
						class="border-border bg-card/45 flex items-center justify-between gap-4 border-b px-4 py-3 last:border-0"
					>
						<div>
							<p class="text-sm font-medium">{run.workflowName}</p>
							<p class="text-muted-foreground text-xs">
								Version {run.version} · {new Date(run.createdAt).toLocaleString()}
							</p>
						</div>
						<span class="text-xs capitalize">{run.status}</span>
					</div>{/each}
			</div>
		</section>{/if}
</div>
