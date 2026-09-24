<script lang="ts">
	// What Lumina has proposed and what it has already run. Approving a patch is
	// the one destructive action here, so it stays behind a confirm.
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import {
		createSelfImprovementViewModel,
		type ImprovementChange
	} from '#lib/settings/self-improvement.svelte.js';
	import { toast } from 'svelte-sonner';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';

	const vm = createSelfImprovementViewModel();

	async function decide(change: ImprovementChange, approve: boolean) {
		if (
			approve &&
			!confirm(
				'Apply this proposed SOUL.md patch? The server will reject it if the file changed since review.'
			)
		)
			return;
		if (await vm.decide(change, approve))
			toast.success(approve ? 'SOUL.md patch applied.' : 'Proposal rejected.');
	}

	onMount(() => void vm.load());
</script>

<StatePanel loading={vm.isLoading} error={vm.error} empty={false} onRetry={() => void vm.load()}>
	<div class="grid gap-5">
		<SettingsSection
			title="SOUL proposals"
			description="Inspect the minimal patch before approving it."
		>
			{#if vm.pendingChanges.length === 0}
				<p class="text-muted-foreground text-sm">
					Nothing waiting on you. Proposals appear here after a SOUL review runs.
				</p>
			{:else}
				<div class="grid gap-4">
					{#each vm.pendingChanges as change (change.id)}
						<article class="border-border/70 rounded-xl border p-4">
							<h3 class="font-semibold">{change.title}</h3>
							<p class="text-muted-foreground mt-1 text-sm">{change.summary}</p>
							{#if change.patch}<pre class="code-plate mt-3 max-h-64">{change.patch}</pre>{/if}
							<div class="mt-3 flex justify-end gap-2">
								<Button
									variant="destructive"
									size="sm"
									onclick={() => void decide(change, false)}
									disabled={!vm.canManage}>Reject</Button
								>
								<Button size="sm" onclick={() => void decide(change, true)} disabled={!vm.canManage}
									>Approve patch</Button
								>
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</SettingsSection>

		<SettingsSection
			title="Reports"
			description="Review what each run changed, and roll back a guarded live run."
		>
			<div class="grid gap-2">
				{#if vm.runs.length === 0}
					<p class="text-muted-foreground text-sm">No reviews yet.</p>
				{/if}
				{#each vm.runs as run (run.id)}
					<details class="border-border/70 rounded-lg border p-3">
						<summary class="cursor-pointer text-sm font-medium capitalize"
							>{run.kind} · {run.status.replace('_', ' ')} · {new Date(
								run.createdAt
							).toLocaleString()}</summary
						>
						{#if run.reportMarkdown}<pre
								class="code-plate mt-3 max-h-80">{run.reportMarkdown}</pre>{/if}
						{#if run.status === 'succeeded' && !run.dryRun && run.kind === 'curator'}
							<Button
								class="mt-3"
								variant="destructive"
								size="sm"
								onclick={() => void vm.rollback(run)}
								disabled={!vm.canManage}>Roll back this run</Button
							>
						{/if}
					</details>
				{/each}
			</div>
		</SettingsSection>

		<Button
			variant="ghost"
			class="w-fit gap-1"
			onclick={() => void vm.load()}
			disabled={vm.isLoading}
		>
			<RefreshCw class="size-3.5" />Refresh
		</Button>
	</div>
</StatePanel>

<style>
	/* Was a hardcoded bg-black/25, invisible against the light-mode surface. */
	.code-plate {
		overflow: auto;
		white-space: pre-wrap;
		border-radius: 0.5rem;
		border: 1px solid var(--lv-code-plate-stroke);
		background: var(--lv-code-plate);
		padding: 0.75rem;
		font-size: 0.75rem;
	}
</style>
