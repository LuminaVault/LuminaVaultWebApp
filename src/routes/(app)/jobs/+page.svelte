<script lang="ts">
	import { onMount } from 'svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import {
		describeHermesMirrorError,
		listMirroredJobs,
		type HermesMirroredJob,
		type HermesMirroredJobsSource
	} from '#lib/api/hermes-mirror.js';
	import {
		deleteMirroredJob,
		pauseMirroredJob,
		resumeMirroredJob,
		triggerMirroredJob
	} from '#lib/api/hermes-jobs.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';
	import { Pause, Play, RefreshCw, Trash2, Zap } from '@lucide/svelte';

	let jobs = $state<HermesMirroredJob[]>([]);
	let source = $state<HermesMirroredJobsSource>('live');
	let loading = $state(true);
	let error = $state<string | null>(null);
	let busy = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const response = await listMirroredJobs(session.api);
			jobs = response.jobs ?? [];
			source = response.source ?? 'live';
		} catch (err) {
			error = describeHermesMirrorError(err, 'Could not load jobs from your Hermes.');
		} finally {
			loading = false;
		}
	}

	async function act(id: string, label: string, fn: (id: string) => Promise<unknown>) {
		if (busy) return;
		busy = id;
		try {
			await fn(id);
			toast.success(label);
			await load();
		} catch (err) {
			toast.error(describeHermesMirrorError(err, `Could not ${label.toLowerCase()}.`));
		} finally {
			busy = null;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-6">
	<PageHeader
		title="Jobs"
		description="Cron jobs on your Hermes. Pause, resume or run them from here — they execute on your VPS, and their output lands in Today."
	>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<StatePanel
		{loading}
		{error}
		empty={jobs.length === 0}
		emptyTitle="No scheduled jobs"
		onRetry={() => void load()}
	>
		{#if source === 'snapshot'}
			<p class="text-muted-foreground mb-4 text-sm">
				<Badge variant="outline">Snapshot</Badge>
				Hermes did not answer; this is the last copy LuminaVault kept.
			</p>
		{/if}
		<ul class="flex flex-col gap-3">
			{#each jobs as job (job.hermesJobID)}
				<li
					class="border-border/60 bg-card/40 flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
				>
					<div class="min-w-0">
						<p class="truncate font-medium">{job.name ?? job.hermesJobID}</p>
						<p class="text-muted-foreground font-mono text-xs">
							{job.schedule ?? 'schedule unknown'}
							{#if job.paused}· paused{/if}
						</p>
					</div>
					<div class="flex flex-wrap gap-2">
						{#if job.paused}
							<Button
								size="sm"
								variant="outline"
								disabled={busy !== null}
								onclick={() =>
									void act(job.hermesJobID, 'Resumed', (id) => resumeMirroredJob(session.api, id))}
							>
								<Play class="size-3.5" /> Resume
							</Button>
						{:else}
							<Button
								size="sm"
								variant="outline"
								disabled={busy !== null}
								onclick={() =>
									void act(job.hermesJobID, 'Paused', (id) => pauseMirroredJob(session.api, id))}
							>
								<Pause class="size-3.5" /> Pause
							</Button>
						{/if}
						<Button
							size="sm"
							variant="outline"
							disabled={busy !== null}
							onclick={() =>
								void act(job.hermesJobID, 'Triggered', (id) => triggerMirroredJob(session.api, id))}
						>
							<Zap class="size-3.5" /> Run now
						</Button>
						<Button
							size="sm"
							variant="ghost"
							disabled={busy !== null}
							onclick={() =>
								void act(job.hermesJobID, 'Deleted', (id) => deleteMirroredJob(session.api, id))}
						>
							<Trash2 class="size-3.5" />
						</Button>
					</div>
				</li>
			{/each}
		</ul>
	</StatePanel>
</div>
