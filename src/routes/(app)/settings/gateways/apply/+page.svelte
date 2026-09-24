<script lang="ts">
	import { resolve } from '$app/paths';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { parseHermesApplyEvent } from '#lib/settings/hermes-apply-events.js';
	import type { HermesGatewayApplyJobStatus } from '#lib/settings/types.js';
	import { formatSettingsError } from '#lib/settings/errors.js';
	import { isAPIError } from '#lib/api/errors.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft } from '@lucide/svelte';

	function toastApplyResult(finalJob: HermesGatewayApplyJobStatus): void {
		if (finalJob.state === 'succeeded') {
			toast.success('Gateways applied successfully.');
			return;
		}
		if (finalJob.state === 'failed') {
			toast.error(finalJob.errorMessage ?? 'Apply failed.');
		}
	}

	let isRunning = $state(false);
	let error = $state<string | null>(null);
	let unavailable = $state(false);
	let job = $state(null as HermesGatewayApplyJobStatus | null);
	let logLines = $state<string[]>([]);

	async function startApply() {
		isRunning = true;
		error = null;
		unavailable = false;
		job = null;
		logLines = [];

		try {
			const started = await session.api.request<{ jobID: string }>('/v1/me/hermes-gateways/apply', {
				method: 'POST'
			});

			await session.api.requestStream(`/v1/me/hermes-gateways/apply/${started.jobID}/stream`, {
				method: 'GET',
				onEvent: (data) => {
					const event = parseHermesApplyEvent(data);
					switch (event.kind) {
						case 'step':
							logLines = [
								...logLines,
								`${event.step.id}: ${event.step.state}${event.step.detail ? ` — ${event.step.detail}` : ''}`
							];
							break;
						case 'status':
							logLines = [...logLines, `Job status: ${event.state}`];
							break;
						case 'done':
							job = event.snapshot;
							logLines = [...logLines, `Done: ${event.snapshot.state}`];
							break;
						case 'error':
							error = event.message;
							break;
					}
				}
			});

			const finalJob = job;
			if (finalJob) toastApplyResult(finalJob);
		} catch (err) {
			if (isAPIError(err) && err.kind === 'httpError' && err.statusCode === 404) {
				unavailable = true;
				error = 'Apply unavailable — per-tenant containers are disabled on this deployment.';
			} else {
				error = formatSettingsError(err, 'Apply failed.');
				toast.error(error);
			}
		} finally {
			isRunning = false;
		}
	}

	setPageTitle(() => 'Apply gateways');
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href={resolve('settings/gateways')}
			><ArrowLeft class="size-4" />Gateways</Button
		>

		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				Re-seed Hermes env vars and restart the container with your saved gateway config.
			</p>
		</div>
	</header>

	<SettingsSection title="Apply job">
		<Button disabled={isRunning} onclick={() => void startApply()}>
			{isRunning ? 'Applying…' : 'Start apply'}
		</Button>
	</SettingsSection>

	{#if unavailable}
		<p class="text-muted-foreground text-sm">{error}</p>
	{:else if error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}

	{#if job}
		<SettingsSection title="Result">
			<p class="text-sm">State: <strong>{job.state}</strong></p>
			<ul class="mt-3 space-y-1 text-sm">
				{#each job.steps as step (step.id)}
					<li>
						<span class="font-mono text-xs">{step.id}</span> — {step.state}
						{#if step.detail}
							<span class="text-muted-foreground">({step.detail})</span>
						{/if}
					</li>
				{/each}
			</ul>
		</SettingsSection>
	{/if}

	{#if logLines.length > 0}
		<SettingsSection title="Stream log">
			<pre
				class="bg-background/60 overflow-x-auto rounded-lg p-3 text-xs leading-relaxed">{logLines.join(
					'\n'
				)}</pre>
		</SettingsSection>
	{/if}
</div>
