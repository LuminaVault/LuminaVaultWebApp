<script lang="ts">
	import type { Path } from '$app/types';
	import DashboardCardShell from './DashboardCardShell.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import type { HermesMirroredJob, HermesMirroredJobsResponse } from '#lib/api/hermes-mirror.js';
	import type { components } from '#lib/types/generated/api.js';

	type CronJob = components['schemas']['DashboardCronJobDTO'];

	interface Row {
		id: string;
		name: string;
		schedule: string;
		status: string | null;
	}

	let {
		jobs = [],
		count = 0,
		/**
		 * `GET /v1/hermes/mirror/jobs`, when it answered. Live jobs from the
		 * user's Hermes win over the home summary; a `snapshot` is the last copy
		 * LuminaVault kept because Hermes did not answer this time.
		 */
		mirror = null,
		loading = false,
		href = 'jobs'
	}: {
		jobs?: CronJob[];
		count?: number;
		mirror?: HermesMirroredJobsResponse | null;
		loading?: boolean;
		href?: Path;
	} = $props();

	function fromMirror(job: HermesMirroredJob): Row {
		return {
			id: job.hermesJobID,
			name: job.name ?? job.hermesJobID,
			schedule: job.schedule ?? 'schedule unknown',
			status: job.paused ? 'paused' : null
		};
	}

	function fromSummary(job: CronJob): Row {
		return {
			id: job.id,
			name: job.name ?? job.id,
			schedule: job.schedule ?? 'schedule unknown',
			status: job.status ?? null
		};
	}

	// An empty snapshot says nothing useful; fall back to the summary then.
	const mirrorRows = $derived(
		mirror && (mirror.source === 'live' || mirror.jobs.length > 0)
			? mirror.jobs.map(fromMirror)
			: null
	);
	const rows = $derived(mirrorRows ?? jobs.map(fromSummary));
	const total = $derived(mirrorRows ? mirrorRows.length : count);
	const isSnapshot = $derived(mirrorRows !== null && mirror?.source === 'snapshot');
</script>

<DashboardCardShell title="Crons" count={total} {href} {loading}>
	{#if isSnapshot}
		<p class="text-muted-foreground mb-3 flex items-center gap-2 text-xs">
			<Badge variant="outline" data-testid="crons-snapshot-badge">Snapshot</Badge>
			<span>Hermes did not answer; this is the last copy LuminaVault kept.</span>
		</p>
	{/if}
	{#if rows.length === 0}
		<p class="text-muted-foreground text-sm">No scheduled jobs yet.</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each rows as job (job.id)}
				<li class="border-border/50 border-b pb-3 last:border-0 last:pb-0">
					<p class="truncate text-sm font-semibold">{job.name}</p>
					<p class="text-muted-foreground font-mono text-[11px]">
						{job.schedule}
						{#if job.status}
							· {job.status}
						{/if}
					</p>
				</li>
			{/each}
		</ul>
	{/if}
</DashboardCardShell>
