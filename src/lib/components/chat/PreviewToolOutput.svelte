<script lang="ts">
	import { session } from '#lib/stores/session.svelte.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import type { HermesRunEvent } from '#lib/chat/tool-trail.js';

	let { runID, seq }: { runID: string; seq: number } = $props();

	let event = $state<HermesRunEvent | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	// The event rows are already persisted, so a preview reads one back rather
	// than storing anything new. Asking for the window around it and picking
	// the match keeps this to one request.
	$effect(() => {
		const wantedRun = runID;
		const wantedSeq = seq;
		loading = true;
		error = null;
		event = null;
		session.api
			.request<{
				events: HermesRunEvent[];
			}>(
				`/v1/hermes/runs/${encodeURIComponent(wantedRun)}/events?after=${Math.max(0, wantedSeq - 1)}`
			)
			.then((response) => {
				if (wantedRun !== runID || wantedSeq !== seq) return;
				event = response.events?.find((item) => item.seq === wantedSeq) ?? null;
			})
			.catch((err: unknown) => {
				if (wantedRun !== runID || wantedSeq !== seq) return;
				error = err instanceof Error ? err.message : 'Could not load this step.';
			})
			.finally(() => {
				if (wantedRun === runID && wantedSeq === seq) loading = false;
			});
	});

	const body = $derived(event ? JSON.stringify(event.payload, null, 2) : '');
</script>

<StatePanel
	{loading}
	{error}
	empty={!loading && !error && !event}
	emptyTitle="Step not found"
	emptyDescription="This step is no longer in the run's history."
>
	{#if event}
		<div class="space-y-2">
			<p class="text-muted-foreground text-[0.65rem] font-semibold uppercase tracking-[0.18em]">
				{event.event}
			</p>
			<pre
				class="border-border/60 bg-muted/40 overflow-x-auto rounded-lg border p-2 font-mono text-[0.7rem] leading-snug">{body}</pre>
		</div>
	{/if}
</StatePanel>
