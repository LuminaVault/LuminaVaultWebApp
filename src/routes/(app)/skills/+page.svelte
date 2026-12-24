<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import MetricTile from '#lib/components/parity/MetricTile.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import SectionPanel from '#lib/components/parity/SectionPanel.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { describeHermesMirrorError, setMirroredSkillEnabled } from '#lib/api/hermes-mirror.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { formatDateTime } from '#lib/parity/format.js';
	import type { Skill, SkillListResponse } from '#lib/parity/types.js';
	import type { ImprovementResource } from '#lib/settings/self-improvement.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';
	import { RefreshCw } from '@lucide/svelte';

	let skills = $state<Skill[]>([]);
	let selected = $state<Skill | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let resources = $state<ImprovementResource[]>([]);
	/** Name of the Hermes skill whose toggle is in flight, so it cannot be flipped twice. */
	let toggling = $state<string | null>(null);

	const enabled = $derived(skills.filter((skill) => skill.enabled).length);
	const builtin = $derived(skills.filter((skill) => skill.source === 'builtin').length);
	const vaultAuthored = $derived(skills.filter((skill) => skill.source === 'vault').length);
	// `GET /v1/skills` appends the skills mirrored from the user's own Hermes
	// with `source: "hermes"`. They run on Hermes, so they get their own group
	// and a toggle instead of run controls.
	const ownSkills = $derived(skills.filter((skill) => skill.source !== 'hermes'));
	const hermesSkills = $derived(skills.filter((skill) => skill.source === 'hermes'));
	const selectedResource = $derived(
		resources.find((resource) => resource.kind === 'skill' && resource.name === selected?.name)
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [response, improvement] = await Promise.all([
				session.api.request<SkillListResponse>(parityEndpoints.agent.skills()),
				session.api.request<{ skills: ImprovementResource[] }>('/v1/me/improvement/resources')
			]);
			skills = response.skills ?? [];
			resources = improvement.skills ?? [];
			selected = skills[0] ?? null;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load skills.';
		} finally {
			loading = false;
		}
	}

	async function setPinned(resource: ImprovementResource, pinned: boolean) {
		try {
			const updated = await session.api.request<ImprovementResource>(
				`/v1/me/improvement/resources/${resource.kind}/${encodeURIComponent(resource.name)}`,
				{ method: 'PATCH', body: { pinned } }
			);
			resources = resources.map((item) =>
				item.kind === updated.kind && item.name === updated.name ? updated : item
			);
			toast.success(
				updated.pinned ? 'Skill protected from curator.' : 'Curator protection removed.'
			);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not update curator protection.';
		}
	}

	async function setHermesSkillEnabled(skill: Skill, value: boolean) {
		if (toggling) return;
		toggling = skill.name;
		try {
			const updated = await setMirroredSkillEnabled(session.api, skill.name, value);
			skills = skills.map((item) =>
				item.id === skill.id ? { ...item, enabled: updated.enabled } : item
			);
			if (selected?.id === skill.id) selected = { ...skill, enabled: updated.enabled };
			toast.success(
				updated.enabled
					? `${skill.title} enabled on your Hermes.`
					: `${skill.title} disabled on your Hermes.`
			);
		} catch (err) {
			toast.error(describeHermesMirrorError(err, `Could not update ${skill.title}.`));
		} finally {
			toggling = null;
		}
	}

	onMount(() => {
		void load();
	});
</script>

{#snippet skillRow(skill: Skill)}
	<button
		type="button"
		class="hover:bg-muted/40 flex w-full flex-col gap-2 px-3 py-3 text-left {selected?.id ===
		skill.id
			? 'bg-primary/10 text-primary'
			: ''}"
		aria-current={selected?.id === skill.id ? 'true' : undefined}
		onclick={() => (selected = skill)}
	>
		<div class="flex justify-between gap-2">
			<p class="font-medium">{skill.title}</p>
			<Badge variant={skill.enabled ? 'secondary' : 'outline'}
				>{skill.enabled ? 'Enabled' : 'Off'}</Badge
			>
		</div>
		<p class="text-muted-foreground line-clamp-2 text-sm">{skill.descriptionText}</p>
	</button>
{/snippet}

<div class="mx-auto flex w-full max-w-7xl flex-col gap-6">
	<PageHeader
		title="Skills"
		description="Your agent skills — what each one does, when it runs, and how often it is allowed to."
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
		empty={skills.length === 0}
		emptyTitle="No skills available"
		onRetry={() => void load()}
	>
		<div class="grid gap-3 sm:grid-cols-4">
			<MetricTile label="Skills" value={skills.length} />
			<MetricTile label="Enabled" value={enabled} />
			<MetricTile label="Built in" value={builtin} />
			<MetricTile label="Vault-authored" value={vaultAuthored} />
		</div>

		<div class="grid gap-4 lg:grid-cols-[minmax(18rem,28rem)_1fr]">
			<div class="border-border/70 bg-card/30 max-h-[42rem] overflow-auto rounded-lg border">
				<ul class="divide-border/40 divide-y" aria-label="LuminaVault skills">
					{#each ownSkills as skill (skill.id)}
						<li>{@render skillRow(skill)}</li>
					{/each}
				</ul>

				{#if hermesSkills.length > 0}
					<section aria-labelledby="hermes-skills-heading" data-testid="hermes-skills-section">
						<h2
							id="hermes-skills-heading"
							class="lv-kicker border-border/40 bg-muted/20 border-y px-3 py-2"
						>
							From your Hermes ({hermesSkills.length})
						</h2>
						<ul class="divide-border/40 divide-y">
							{#each hermesSkills as skill (skill.id)}
								<li class="flex items-stretch">
									<div class="min-w-0 flex-1">{@render skillRow(skill)}</div>
									<div class="flex items-center pr-3">
										<Switch
											checked={skill.enabled}
											disabled={toggling !== null}
											aria-label={`${skill.title} enabled on Hermes`}
											onCheckedChange={(value) => void setHermesSkillEnabled(skill, value)}
										/>
									</div>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			</div>

			<div class="rounded-lg border border-border/70 bg-card/40 p-4">
				{#if selected}
					<div class="flex flex-col gap-5">
						<div>
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 class="text-lg font-semibold">{selected.title}</h2>
									<p class="text-muted-foreground text-xs">{selected.name}</p>
								</div>
								<div class="flex flex-wrap gap-2">
									{#if selected.source === 'hermes'}
										<Badge variant="secondary">Runs on your Hermes</Badge>
									{/if}
									<Badge variant="outline" class="capitalize">{selected.capability}</Badge>
								</div>
							</div>
							<p class="text-muted-foreground mt-3 text-sm leading-relaxed">
								{selected.descriptionText}
							</p>
							{#if selected.origin?.kind === 'conversation'}
								<a
									class="text-primary mt-3 inline-block text-sm underline-offset-4 hover:underline"
									href={resolve(`chat/${selected.origin.id}`)}>Created from a chat — open it</a
								>
							{:else if selected.origin?.kind === 'card'}
								<a
									class="text-primary mt-3 inline-block text-sm underline-offset-4 hover:underline"
									href={resolve('teams/boards')}>Promoted from a board card — open boards</a
								>
							{/if}
						</div>

						{#if selected.source === 'hermes'}
							<SectionPanel title="On your Hermes">
								<label class="flex items-center justify-between gap-4 text-sm">
									<span
										><span class="block font-medium">Enabled</span><span
											class="text-muted-foreground text-xs"
											>Runs and schedules stay on Hermes; LuminaVault only mirrors the switch.</span
										></span
									>
									<Switch
										checked={selected.enabled}
										disabled={toggling !== null}
										onCheckedChange={(value) => void setHermesSkillEnabled(selected!, value)}
									/>
								</label>
							</SectionPanel>
						{:else}
							<div class="grid gap-3 sm:grid-cols-3">
								<MetricTile
									label="Daily runs"
									value={`${selected.dailyRunCount}/${selected.dailyRunCap}`}
								/>
								<MetricTile label="Last status" value={selected.lastStatus ?? 'None'} />
								<MetricTile label="Last run" value={formatDateTime(selected.lastRunAt)} />
							</div>
						{/if}

						{#if selectedResource}
							<SectionPanel title="Curator protection">
								<label class="flex items-center justify-between gap-4 text-sm">
									<span
										><span class="block font-medium">Pin this skill</span><span
											class="text-muted-foreground text-xs"
											>Pinned skills are never consolidated, marked stale, or archived.</span
										></span
									>
									<input
										type="checkbox"
										checked={selectedResource.pinned}
										onchange={(event) =>
											void setPinned(selectedResource!, event.currentTarget.checked)}
									/>
								</label>
							</SectionPanel>
						{/if}

						<SectionPanel title="Body excerpt">
							<pre
								class="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-border/70 bg-black/20 p-3 text-xs">{selected.bodyExcerpt}</pre>
						</SectionPanel>
					</div>
				{:else}
					<p class="text-muted-foreground text-sm">Select a skill.</p>
				{/if}
			</div>
		</div>
	</StatePanel>
</div>
