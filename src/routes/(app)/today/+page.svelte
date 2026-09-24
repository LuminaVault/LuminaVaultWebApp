<script lang="ts">
	import { onMount } from 'svelte';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import MetricTile from '#lib/components/parity/MetricTile.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import SectionPanel from '#lib/components/parity/SectionPanel.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { friendlyLoadError } from '#lib/dashboard/format.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { formatDateOnly, formatDateTime } from '#lib/parity/format.js';
	import type { MeTodayResponse, SkillOutput, SkillOutputListResponse } from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { RefreshCw } from '@lucide/svelte';

	let today = $state<MeTodayResponse | null>(null);
	let outputs = $state<SkillOutput[]>([]);
	let streakDays = $state(0);
	let activeRun = $state(false);
	let loading = $state(true);
	let error = $state<string | null>(null);

	/** `silent` keeps the page rendered while a background refresh runs. */
	async function load({ silent = false }: { silent?: boolean } = {}) {
		if (!silent) loading = true;
		error = null;
		try {
			const [todayResponse, outputResponse] = await Promise.all([
				session.api.request<MeTodayResponse>(parityEndpoints.today.snapshot()),
				session.api.request<SkillOutputListResponse>(parityEndpoints.today.outputs({ limit: 40 }))
			]);
			today = todayResponse;
			outputs = outputResponse.outputs ?? [];
			streakDays = outputResponse.streakDays ?? 0;
			activeRun = outputResponse.activeRun ?? false;
		} catch (err) {
			error = friendlyLoadError(err, 'Could not load today.');
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void load();
	});

	/** Captures and skill outputs land here from the phone; keep the tab current. */
	$effect(() => startRevalidation(() => load({ silent: true })).stop);
</script>

<div class="flex flex-col gap-6">
	<PageHeader
		title="Today"
		description="Your day in one place: what you captured, what you unlocked, and what your skills produced."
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

	<StatePanel {loading} {error} empty={!today && outputs.length === 0} onRetry={() => void load()}>
		<div class="grid gap-3 sm:grid-cols-4">
			<MetricTile label="Date" value={formatDateOnly(today?.date)} />
			<MetricTile label="Memories today" value={today?.memories?.length ?? 0} />
			<MetricTile label="Achievements" value={today?.achievements?.length ?? 0} />
			<MetricTile
				label="Output streak"
				value={`${streakDays}d`}
				hint={activeRun ? 'Run active' : 'No active run'}
			/>
		</div>

		{#if today?.soulExcerpt}
			<section class="border-border/70 bg-card/40 rounded-lg border p-4">
				<p class="text-muted-foreground text-xs">Agent context</p>
				<p class="mt-2 text-sm leading-relaxed">{today.soulExcerpt}</p>
			</section>
		{/if}

		<div class="grid gap-6 lg:grid-cols-[1fr_22rem]">
			<SectionPanel
				title="Skill outputs"
				description="Briefs, syntheses, pattern findings, and capture enrichments."
			>
				<div class="flex flex-col gap-3">
					{#each outputs as output (output.id)}
						<article class="border-border/70 bg-card/40 rounded-lg border p-4">
							<div class="flex flex-wrap items-start justify-between gap-2">
								<div>
									<h2 class="font-medium">{output.headline}</h2>
									<p class="text-muted-foreground text-xs">
										{output.skillName} · {formatDateTime(output.createdAt)}
									</p>
								</div>
								<Badge variant="outline" class="capitalize"
									>{output.kind.replaceAll('_', ' ')}</Badge
								>
							</div>
							<div class="mt-3">
								<MarkdownContent source={output.body} finalized />
							</div>
						</article>
					{:else}
						<p class="text-muted-foreground rounded-lg border border-border/70 p-4 text-sm">
							No skill outputs yet.
						</p>
					{/each}
				</div>
			</SectionPanel>

			<div class="flex flex-col gap-6">
				<SectionPanel title="Suggested actions">
					<div class="flex flex-col gap-2">
						{#each today?.suggestedActions ?? [] as action (action)}
							<div class="rounded-lg border border-border/70 bg-card/40 p-3 text-sm">{action}</div>
						{:else}
							<p class="text-muted-foreground text-sm">No suggested actions.</p>
						{/each}
					</div>
				</SectionPanel>

				<SectionPanel title="Recent achievements">
					<div class="flex flex-col gap-2">
						{#each today?.achievements ?? [] as achievement (achievement.key)}
							<div class="rounded-lg border border-border/70 bg-card/40 p-3">
								<p class="text-sm font-medium">{achievement.title}</p>
								<p class="text-muted-foreground text-xs">
									{achievement.description ?? achievement.tier ?? 'Unlocked'}
								</p>
							</div>
						{:else}
							<p class="text-muted-foreground text-sm">No achievements today.</p>
						{/each}
					</div>
				</SectionPanel>
			</div>
		</div>
	</StatePanel>
</div>
