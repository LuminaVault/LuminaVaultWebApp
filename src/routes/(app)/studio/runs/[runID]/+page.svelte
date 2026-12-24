<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import { WorkflowRunMonitor } from '#lib/workflows/workflow-run-monitor.svelte.js';
	import { ArrowLeft, CircleStop, Play, RefreshCw, RotateCcw, Wifi } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	const runID = $derived(page.params.runID ?? '');
	let monitor = $state(new WorkflowRunMonitor(''));
	const terminal = new Set(['succeeded', 'failed', 'cancelled', 'timedOut']);
	const money = (micros?: number) => `$${((micros ?? 0) / 1_000_000).toFixed(4)}`;

	$effect(() => {
		const id = runID;
		if (!id) return;
		const instance = new WorkflowRunMonitor(id);
		monitor = instance;
		void instance.load();
		return () => instance.stop();
	});

	async function retry() {
		try {
			const run = await monitor.retry();
			await goto(resolve(`studio/runs/${run.id}`));
		} catch {
			toast.error('Could not retry this workflow.');
		}
	}

	setPageTitle(() => monitor.run?.workflowName);
</script>

{#if monitor.loading}
	<p class="text-muted-foreground">Loading run…</p>
{:else if monitor.error && !monitor.run}
	<p class="text-destructive" role="alert">{monitor.error}</p>
{:else if monitor.run}
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-5 pb-12">
		<header class="flex flex-wrap items-start justify-between gap-4">
			<div class="flex min-w-0 items-start gap-3">
				<a
					href={resolve('studio')}
					aria-label="Back to Studio"
					class="rounded-lg p-2 hover:bg-muted"><ArrowLeft class="size-4" /></a
				>
				<div>
					<div class="flex flex-wrap items-center gap-2">
						<span class="rounded-full bg-primary/10 px-2 py-1 text-xs capitalize text-primary"
							>{monitor.run.status}</span
						>
						{#if monitor.connected}<span class="flex items-center gap-1 text-xs text-emerald-500"
								><Wifi class="size-3" />Live</span
							>{/if}
					</div>
					<p class="mt-1 text-xs text-muted-foreground">
						Run {monitor.run.id} · Published version {monitor.run.version}
					</p>
				</div>
			</div>
			<div class="flex gap-2">
				<Button variant="outline" size="sm" class="gap-1" onclick={() => void monitor.refresh()}
					><RefreshCw class="size-3.5" />Refresh</Button
				>
				{#if !monitor.canControl}
					<span class="self-center text-xs text-muted-foreground">Read-only history</span>
				{:else if monitor.run.status === 'paused'}
					<Button size="sm" class="gap-1" onclick={() => void monitor.resume()}
						><Play class="size-3.5" />Resume</Button
					>
				{:else if terminal.has(monitor.run.status)}
					<Button size="sm" class="gap-1" onclick={() => void retry()}
						><RotateCcw class="size-3.5" />Retry</Button
					>
				{:else}
					<Button
						variant="destructive"
						size="sm"
						class="gap-1"
						onclick={() => void monitor.cancel()}><CircleStop class="size-3.5" />Cancel</Button
					>
				{/if}
			</div>
		</header>

		<section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			<div class="rounded-xl border border-border bg-card/45 p-4">
				<p class="text-xs uppercase tracking-wide text-muted-foreground">Trigger</p>
				<p class="mt-2 font-medium capitalize">{monitor.run.trigger}</p>
			</div>
			<div class="rounded-xl border border-border bg-card/45 p-4">
				<p class="text-xs uppercase tracking-wide text-muted-foreground">Managed spend</p>
				<p class="mt-2 font-medium">{money(monitor.run.managedSpendUsdMicros)}</p>
			</div>
			<div class="rounded-xl border border-border bg-card/45 p-4">
				<p class="text-xs uppercase tracking-wide text-muted-foreground">Run ceiling</p>
				<p class="mt-2 font-medium">{money(monitor.run.managedSpendLimitUsdMicros)}</p>
			</div>
			<div class="rounded-xl border border-border bg-card/45 p-4">
				<p class="text-xs uppercase tracking-wide text-muted-foreground">Started</p>
				<p class="mt-2 text-sm font-medium">
					{new Date(monitor.run.startedAt ?? monitor.run.createdAt).toLocaleString()}
				</p>
			</div>
		</section>

		{#if monitor.run.pauseReason || monitor.run.error}
			<section class="rounded-xl border border-amber-500/35 bg-amber-500/5 p-4">
				<p class="text-sm font-medium">
					{monitor.run.pauseReason ? `Paused: ${monitor.run.pauseReason}` : 'Execution error'}
				</p>
				{#if monitor.run.error}<p class="mt-1 text-sm text-muted-foreground">
						{monitor.run.error}
					</p>{/if}
			</section>
		{/if}

		<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<section class="rounded-2xl border border-border bg-card/35 p-5">
				<h2 class="font-semibold">Execution graph</h2>
				<div class="mt-4 space-y-3">
					{#each monitor.run.nodeRuns as node, index (node.id)}
						<article class="relative rounded-xl border border-border bg-background/45 p-4">
							{#if index < monitor.run.nodeRuns.length - 1}<span
									class="absolute -bottom-4 left-7 h-4 w-px bg-border"
								></span>{/if}
							<div class="flex items-start justify-between gap-3">
								<div>
									<p class="text-sm font-medium">{node.nodeName}</p>
									<p class="mt-1 text-xs text-muted-foreground">
										Attempt {node.attempt}{node.provider ? ` · ${node.provider}` : ''}{node.model
											? ` / ${node.model}`
											: ''}
									</p>
								</div>
								<span class="rounded-md bg-muted px-2 py-1 text-xs capitalize">{node.status}</span>
							</div>
							{#if node.outputPreview}<pre
									class="mt-3 max-h-52 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-xs">{node.outputPreview}</pre>{/if}
							{#if node.error}<p class="mt-3 text-xs text-destructive">{node.error}</p>{/if}
							{#if node.tokensIn || node.tokensOut || node.managedCostUsdMicros}<p
									class="mt-3 text-xs text-muted-foreground"
								>
									{node.tokensIn ?? 0} in · {node.tokensOut ?? 0} out · {money(
										node.managedCostUsdMicros
									)}
								</p>{/if}
						</article>
					{/each}
					{#if monitor.run.nodeRuns.length === 0}<p class="text-sm text-muted-foreground">
							Waiting for the first node to start…
						</p>{/if}
				</div>
			</section>

			<aside class="rounded-2xl border border-border bg-card/35 p-5">
				<div class="flex items-center justify-between">
					<h2 class="font-semibold">Live event log</h2>
					<span class="text-xs text-muted-foreground">{monitor.events.length}</span>
				</div>
				<ol class="mt-4 space-y-4">
					{#each [...monitor.events].reverse() as event (event.id)}
						<li class="border-l border-border pl-3">
							<p class="text-xs font-medium">{event.kind}</p>
							<p class="mt-1 text-xs text-muted-foreground">
								{event.message ?? new Date(event.createdAt).toLocaleTimeString()}
							</p>
						</li>
					{/each}
				</ol>
			</aside>
		</div>
	</div>
{/if}
