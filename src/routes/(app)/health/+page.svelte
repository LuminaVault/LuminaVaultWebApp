<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import SectionPanel from '$lib/components/parity/SectionPanel.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type { HealthDailyResponse, HealthEvent, HealthListResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { RefreshCw } from '@lucide/svelte';

	let events = $state<HealthEvent[]>([]);
	let daily = $state<HealthDailyResponse | null>(null);
	let metricType = $state('steps');
	let loading = $state(true);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const [eventResponse, dailyResponse] = await Promise.all([
				session.api.request<HealthListResponse>(
					parityEndpoints.system.health({ type: metricType, limit: 50 })
				),
				session.api.request<HealthDailyResponse>(
					parityEndpoints.system.healthDaily({ type: metricType, days: 14 })
				)
			]);
			events = eventResponse.events ?? [];
			daily = dailyResponse;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load health data.';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-6">
	<PageHeader
		title="Health"
		description="Server-side health event mirror and daily aggregates for the iOS Health dashboard."
		endpoints={['GET /v1/health', 'GET /v1/health/daily']}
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

	<section class="flex items-end gap-2">
		<label class="flex flex-col gap-1 text-sm">
			<span class="text-muted-foreground text-xs">Metric</span>
			<select class="border-input bg-background h-8 rounded-lg border px-3" bind:value={metricType}>
				<option value="steps">Steps</option>
				<option value="sleep">Sleep</option>
				<option value="heartRate">Heart rate</option>
				<option value="hrv">HRV</option>
			</select>
		</label>
		<Button size="sm" onclick={() => void load()} disabled={loading}>Apply</Button>
	</section>

	<StatePanel {loading} {error} empty={events.length === 0 && !daily} onRetry={() => void load()}>
		<div class="grid gap-3 sm:grid-cols-3">
			<MetricTile label="Events" value={events.length} />
			<MetricTile label="Daily points" value={daily?.days.length ?? 0} />
			<MetricTile label="Metric" value={daily?.type ?? metricType} />
		</div>

		<SectionPanel title="Daily aggregate">
			<div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
				{#each daily?.days ?? [] as day (`${day.date}-${day.type}`)}
					<div class="rounded-lg border border-border/70 bg-card/40 p-3">
						<p class="text-muted-foreground text-xs">{formatDateTime(day.date)}</p>
						<p class="mt-1 text-lg font-semibold">{day.value}</p>
						<p class="text-muted-foreground text-xs">{day.sampleCount} samples</p>
					</div>
				{/each}
			</div>
		</SectionPanel>

		<SectionPanel title="Recent events">
			<div class="flex flex-col gap-2">
				{#each events as event (event.id)}
					<div class="rounded-lg border border-border/70 bg-card/40 p-3">
						<div class="flex justify-between gap-3">
							<p class="font-medium">{event.eventType}</p>
							<p class="text-muted-foreground text-sm">
								{event.valueNumeric ?? event.valueText ?? '—'}
								{event.unit ?? ''}
							</p>
						</div>
						<p class="text-muted-foreground mt-1 text-xs">
							{formatDateTime(event.recordedAt)} · {event.source ?? 'unknown'}
						</p>
					</div>
				{/each}
			</div>
		</SectionPanel>
	</StatePanel>
</div>
