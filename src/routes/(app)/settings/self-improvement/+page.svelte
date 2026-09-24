<script lang="ts">
	// What Lumina is allowed to tidy up on its own. What it has actually
	// proposed and done lives on the Reviews tab.
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { createSelfImprovementViewModel } from '#lib/settings/self-improvement.svelte.js';
	import { toast } from 'svelte-sonner';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Save from '@lucide/svelte/icons/save';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';

	const vm = createSelfImprovementViewModel();

	async function save() {
		if (await vm.save()) toast.success('Self-improvement settings saved.');
	}

	async function runCurator(dryRun: boolean) {
		if (await vm.runCurator(dryRun)) {
			toast.success(dryRun ? 'Curator preview queued.' : 'Curator run queued with backups.');
		}
	}

	onMount(() => void vm.load());
</script>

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
				<div class="flex items-center justify-between gap-4 text-sm">
					<label for="si-enabled">Self-improvement</label>
					<Switch id="si-enabled" bind:checked={vm.settings.enabled} disabled={!vm.canManage} />
				</div>
				<div class="flex items-center justify-between gap-4 text-sm">
					<label for="si-curator">Weekly curator</label>
					<Switch
						id="si-curator"
						bind:checked={vm.settings.curatorEnabled}
						disabled={!vm.canManage || !vm.settings.enabled}
					/>
				</div>
				<div class="flex items-center justify-between gap-4 text-sm">
					<label for="si-consolidate">Consolidate overlapping skills</label>
					<Switch
						id="si-consolidate"
						bind:checked={vm.settings.consolidate}
						disabled={!vm.canManage || !vm.settings.curatorEnabled}
					/>
				</div>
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
			title="SOUL reviewer"
			description="Reviews the last 7–14 days for mission, voice, priority, or constraint drift. Changes always require approval."
		>
			<div class="grid gap-4">
				<div class="flex items-center justify-between gap-4 text-sm">
					<label for="si-soul">Weekly SOUL review</label>
					<Switch
						id="si-soul"
						bind:checked={vm.settings.soulReviewEnabled}
						disabled={!vm.canManage || !vm.settings.enabled}
					/>
				</div>
				<div class="flex items-center justify-between gap-4 text-sm">
					<label for="si-complex">Review complex sessions (5+ tool calls or a new workflow)</label>
					<Switch
						id="si-complex"
						bind:checked={vm.settings.reviewComplexSessions}
						disabled={!vm.canManage || !vm.settings.soulReviewEnabled}
					/>
				</div>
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
					class="w-fit"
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
			<Button variant="ghost" class="gap-1" onclick={() => void vm.load()} disabled={vm.isLoading}>
				<RefreshCw class="size-3.5" />Refresh
			</Button>
		</div>

		{#if vm.pendingChanges.length > 0}
			<p class="border-primary/35 bg-primary/5 rounded-lg border px-4 py-3 text-sm">
				{vm.pendingChanges.length} proposed change{vm.pendingChanges.length === 1 ? '' : 's'} waiting
				on you.

				<a href={resolve('settings/self-improvement/reviews')} class="text-primary hover:underline"
					>Review {vm.pendingChanges.length === 1 ? 'it' : 'them'}</a
				>

				.
			</p>
		{/if}

		<SettingsSection
			title="Protected skills & jobs"
			description="Pinned resources are never consolidated, marked stale, or archived. Pinning a job also protects its backing skill."
		>
			<div class="divide-border/50 divide-y">
				{#each vm.resources as resource (`${resource.kind}:${resource.name}`)}
					<div class="flex items-center justify-between gap-4 py-3">
						<span>
							<span class="block font-medium">{resource.title}</span>
							<span class="text-muted-foreground text-xs capitalize"
								>{resource.kind} · {resource.state}</span
							>
						</span>
						<span class="flex items-center gap-2 text-sm">
							<ShieldCheck class="size-4" aria-hidden="true" />
							<Switch
								aria-label="Protect {resource.title}"
								checked={resource.pinned}
								disabled={!vm.canManage || !resource.curatorManaged || vm.isWorking}
								onCheckedChange={(pinned) => void vm.pin(resource, pinned)}
							/>
						</span>
					</div>
				{/each}
			</div>
		</SettingsSection>
	</div>
</StatePanel>
