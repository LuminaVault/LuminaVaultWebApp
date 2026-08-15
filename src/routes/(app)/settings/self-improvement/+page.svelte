<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import {
		createSelfImprovementViewModel,
		type ImprovementChange
	} from '$lib/settings/self-improvement.svelte';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft, RefreshCw, Save, ShieldCheck } from '@lucide/svelte';

	const vm = createSelfImprovementViewModel();

	async function save() {
		if (await vm.save()) toast.success('Self-improvement settings saved.');
	}

	async function runCurator(dryRun: boolean) {
		if (await vm.runCurator(dryRun)) {
			toast.success(dryRun ? 'Curator preview queued.' : 'Curator run queued with backups.');
		}
	}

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

<div class="mx-auto flex max-w-4xl flex-col gap-6">
	<PageHeader
		title="Self-Improvement"
		description="A tenant-scoped curator and a conservative SOUL.md review loop. Hermes remains the REST inference runtime—there is no second backend."
		endpoints={[
			'GET/PUT /v1/me/improvement',
			'POST /v1/me/improvement/curator/runs',
			'POST /v1/me/improvement/soul/reviews'
		]}
	>
		<div class="flex gap-2">
			<Button variant="ghost" size="sm" class="gap-1 px-0" href="/settings"
				><ArrowLeft class="size-4" />Settings</Button
			>
			<Button
				variant="outline"
				size="sm"
				class="gap-1"
				onclick={() => void vm.load()}
				disabled={vm.isLoading}
			>
				<RefreshCw class="size-3.5" />Refresh
			</Button>
		</div>
	</PageHeader>

	<StatePanel loading={vm.isLoading} error={vm.error} empty={false} onRetry={() => void vm.load()}>
		<div class="grid gap-5">
			{#if vm.status?.message}
				<p
					class="border-border bg-muted/40 text-muted-foreground rounded-lg border px-4 py-3 text-sm"
				>
					{vm.status.message}
				</p>
			{/if}
			<SettingsSection
				title="Curator"
				description="Weekly, low-cost hygiene for vault-authored skills. Five guarded backups are retained."
			>
				<div class="grid gap-4">
					<label class="flex items-center justify-between gap-4"
						><span>Self-improvement</span><input
							type="checkbox"
							bind:checked={vm.settings.enabled}
							disabled={!vm.canManage}
						/></label
					>
					<label class="flex items-center justify-between gap-4"
						><span>Weekly curator</span><input
							type="checkbox"
							bind:checked={vm.settings.curatorEnabled}
							disabled={!vm.canManage || !vm.settings.enabled}
						/></label
					>
					<label class="flex items-center justify-between gap-4"
						><span>Consolidate overlapping skills</span><input
							type="checkbox"
							bind:checked={vm.settings.consolidate}
							disabled={!vm.canManage || !vm.settings.curatorEnabled}
						/></label
					>
					<label class="grid gap-1 text-sm">
						<span>Review model</span>
						<select
							class="border-input bg-background h-10 rounded-md border px-3"
							bind:value={vm.settings.modelMode}
							disabled={!vm.canManage}
						>
							<option value="economy">Economy model</option>
							<option value="main">Main model</option>
						</select>
					</label>
					<p class="text-muted-foreground text-xs">
						Runs every 168 hours after at least two idle hours. Built-in skills are never pruned.
					</p>
				</div>
			</SettingsSection>

			<SettingsSection
				title="SOUL Reviewer"
				description="Reviews the last 7–14 days for mission, voice, priority, or constraint drift. Changes always require approval."
			>
				<div class="grid gap-4">
					<label class="flex items-center justify-between gap-4"
						><span>Weekly SOUL review</span><input
							type="checkbox"
							bind:checked={vm.settings.soulReviewEnabled}
							disabled={!vm.canManage || !vm.settings.enabled}
						/></label
					>
					<label class="flex items-center justify-between gap-4"
						><span>Review complex sessions (5+ tool calls or a new workflow)</span><input
							type="checkbox"
							bind:checked={vm.settings.reviewComplexSessions}
							disabled={!vm.canManage || !vm.settings.soulReviewEnabled}
						/></label
					>
					<label class="grid gap-1 text-sm"
						><span>Review window (days)</span><input
							class="border-input bg-background h-10 rounded-md border px-3"
							type="number"
							min="7"
							max="14"
							bind:value={vm.settings.soulReviewWindowDays}
							disabled={!vm.canManage}
						/></label
					>
					<Button
						variant="outline"
						onclick={() => void vm.reviewSoul()}
						disabled={vm.isWorking ||
							!vm.canManage ||
							!vm.settings.enabled ||
							!vm.settings.soulReviewEnabled}>Review SOUL.md now</Button
					>
				</div>
			</SettingsSection>

			<div class="flex flex-wrap gap-2">
				<Button class="gap-1" onclick={() => void save()} disabled={vm.isWorking || !vm.canManage}
					><Save class="size-4" />Save settings</Button
				>
				<Button
					variant="outline"
					onclick={() => void runCurator(true)}
					disabled={vm.isWorking || !vm.canManage}>Preview curator</Button
				>
				<Button
					variant="outline"
					onclick={() => void runCurator(false)}
					disabled={vm.isWorking ||
						!vm.canManage ||
						!vm.settings.enabled ||
						!vm.settings.curatorEnabled}>Run with backups</Button
				>
			</div>

			{#if vm.pendingChanges.length > 0}
				<SettingsSection
					title="SOUL proposals"
					description="Inspect the minimal patch before approving it."
				>
					<div class="grid gap-4">
						{#each vm.pendingChanges as change (change.id)}
							<article class="border-border/70 rounded-xl border p-4">
								<h3 class="font-semibold">{change.title}</h3>
								<p class="text-muted-foreground mt-1 text-sm">{change.summary}</p>
								{#if change.patch}<pre
										class="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-black/25 p-3 text-xs">{change.patch}</pre>{/if}
								<div class="mt-3 flex justify-end gap-2">
									<Button
										variant="destructive"
										size="sm"
										onclick={() => void decide(change, false)}
										disabled={!vm.canManage}>Reject</Button
									>
									<Button
										size="sm"
										onclick={() => void decide(change, true)}
										disabled={!vm.canManage}>Approve patch</Button
									>
								</div>
							</article>
						{/each}
					</div>
				</SettingsSection>
			{/if}

			<SettingsSection
				title="Protected skills & jobs"
				description="Pinned resources are never consolidated, marked stale, or archived. Pinning a job also protects its backing skill."
			>
				<div class="divide-border/50 divide-y">
					{#each vm.resources as resource (`${resource.kind}:${resource.name}`)}
						<label class="flex items-center justify-between gap-4 py-3">
							<span
								><span class="block font-medium">{resource.title}</span><span
									class="text-muted-foreground text-xs capitalize"
									>{resource.kind} · {resource.state}</span
								></span
							>
							<span class="flex items-center gap-2 text-sm"
								><ShieldCheck class="size-4" /><input
									type="checkbox"
									checked={resource.pinned}
									disabled={!vm.canManage || !resource.curatorManaged || vm.isWorking}
									onchange={(event) => void vm.pin(resource, event.currentTarget.checked)}
								/></span
							>
						</label>
					{/each}
				</div>
			</SettingsSection>

			<SettingsSection
				title="Reports"
				description="Review curator REPORT.md output and roll back guarded live runs."
			>
				<div class="grid gap-2">
					{#if vm.runs.length === 0}<p class="text-muted-foreground text-sm">
							No reviews yet.
						</p>{/if}
					{#each vm.runs as run (run.id)}
						<details class="border-border/70 rounded-lg border p-3">
							<summary class="cursor-pointer text-sm font-medium capitalize"
								>{run.kind} · {run.status.replace('_', ' ')} · {new Date(
									run.createdAt
								).toLocaleString()}</summary
							>
							{#if run.reportMarkdown}<pre
									class="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-black/20 p-3 text-xs">{run.reportMarkdown}</pre>{/if}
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
		</div>
	</StatePanel>
</div>
