<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import MetricTile from '#lib/components/parity/MetricTile.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import SectionPanel from '#lib/components/parity/SectionPanel.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import LearnedThisWeek from '#lib/components/learned/LearnedThisWeek.svelte';
	import MeetingBriefDialog from '#lib/components/meeting/MeetingBriefDialog.svelte';
	import NextMeetingCard from '#lib/components/meeting/NextMeetingCard.svelte';
	import ReviewActions from '#lib/components/resurface/ReviewActions.svelte';
	import { friendlyLoadError } from '#lib/dashboard/format.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { LEARNED_PARAM } from '#lib/learned/learned.js';
	import { createLearnedDigest } from '#lib/learned/learned-digest.svelte.js';
	import { createMeetingBriefs } from '#lib/meeting/meeting-brief-state.svelte.js';
	import { MEETING_PARAM } from '#lib/meeting/meeting-brief.js';
	import { formatDateOnly, formatDateTime } from '#lib/parity/format.js';
	import type { MeTodayResponse, SkillOutput, SkillOutputListResponse } from '#lib/parity/types.js';
	import { createResurfaceQueue } from '#lib/resurface/resurface-queue.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { RefreshCw } from '@lucide/svelte';

	/**
	 * "To revisit": up to ten memories the server picked for another look,
	 * answered in place. Loaded beside the snapshot, not inside it — a dead
	 * resurfacing endpoint must not blank the rest of the day.
	 */
	const revisit = createResurfaceQueue({ api: session.api, limit: 10 });

	/**
	 * "What I learned this week", first on the page and, like "To revisit",
	 * loaded beside the snapshot so either can fail alone. Not reloaded by the
	 * background revalidation: an answer still in flight would come straight
	 * back from a refresh that raced it.
	 */
	const learned = createLearnedDigest({ api: session.api });
	let learnedSection = $state<ReturnType<typeof LearnedThisWeek> | null>(null);

	/**
	 * "Next meeting" and the `?meeting=<id>` dialog share one brief cache: a
	 * brief costs the server an embedding, so each event's is asked for once
	 * per page. Loaded beside the snapshot, like the two above. Shown whether
	 * or not the user opted in to the push — the opt-in is only about the phone.
	 */
	const meetings = createMeetingBriefs({ api: session.api });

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
		void revisit.load();
		if (!silent) void learned.load();
		// Every load, background ones too: the next meeting moves with the
		// clock, and a brief already fetched comes from the cache.
		void meetings.next.load();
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

	/**
	 * `/today?learned=1` is the web twin of the iOS push's
	 * `luminavault://learned`: land on the digest, not the top of the day.
	 * Both hooks, because neither covers both arrivals: a direct load mounts
	 * this page after the app shell's session gate, past the initial
	 * navigation `afterNavigate` would have seen, and a client-side arrival
	 * (the Home row) has SvelteKit reset focus and scroll after `onMount`.
	 */
	function landOnLearned(url: URL | undefined) {
		if (url?.searchParams.get(LEARNED_PARAM) === '1') learnedSection?.focusHeading();
	}

	/**
	 * `/today?meeting=<id>` is the web twin of the pre-meeting push's
	 * `luminavault://meeting/<id>`: open that meeting's brief in a dialog.
	 * Same two hooks as the learned deep link, for the same reason.
	 */
	function openLinkedMeeting(url: URL | undefined) {
		const id = url?.searchParams.get(MEETING_PARAM);
		if (id) void meetings.linked.open(id);
		else if (url) meetings.linked.close();
	}

	function closeLinkedMeeting() {
		meetings.linked.close();
		const url = new URL(window.location.href);
		if (!url.searchParams.has(MEETING_PARAM)) return;
		void goto(resolve('today'), { replace: true, shallow: true });
	}

	onMount(() => {
		void load();
		const url = new URL(window.location.href);
		landOnLearned(url);
		openLinkedMeeting(url);
	});

	afterNavigate(({ to }) => {
		landOnLearned(to?.url);
		openLinkedMeeting(to?.url);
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

	<NextMeetingCard meeting={meetings.next} />

	<LearnedThisWeek bind:this={learnedSection} digest={learned} />

	<StatePanel {loading} {error} empty={!today && outputs.length === 0} onRetry={() => void load()}>
		<div class="grid gap-3 sm:grid-cols-4">
			<MetricTile label="Date" value={formatDateOnly(today?.date)} />
			<!-- It used to be "Memories today", counting a `memories` field the
			     snapshot never carries, so it read 0 for everyone. -->
			<MetricTile
				label="To revisit"
				value={revisit.status === 'loaded' ? revisit.items.length : '—'}
			/>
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

		<section class="flex flex-col gap-3" aria-labelledby="today-revisit-heading">
			<div>
				<h2 id="today-revisit-heading" class="text-base font-semibold">To revisit</h2>
				<p class="text-muted-foreground mt-1 text-sm">
					A few memories worth another look today. Keep one, or say when to see it again.
				</p>
			</div>
			{#if revisit.status === 'loading'}
				<p class="text-muted-foreground text-sm">Finding what to revisit…</p>
			{:else if revisit.status === 'failed'}
				<p class="text-muted-foreground text-sm">Couldn't load what to revisit.</p>
			{:else}
				<ul class="flex flex-col gap-2">
					{#each revisit.items as item (item.memoryId)}
						<li
							class="border-border/70 bg-card/40 flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
						>
							<div class="flex min-w-0 flex-col gap-1">
								<a
									href={resolve(`memories?memory=${encodeURIComponent(item.memoryId)}`)}
									class="hover:text-primary line-clamp-2 text-sm font-medium"
								>
									{item.snippet}
								</a>
								<p class="text-muted-foreground text-xs">{item.why}</p>
							</div>
							<ReviewActions
								label="When to see this again: {item.snippet}"
								onreview={(action) => void revisit.review(item.memoryId, action)}
							/>
						</li>
					{:else}
						<li class="text-muted-foreground rounded-lg border border-border/70 p-3 text-sm">
							Nothing to revisit today.
						</li>
					{/each}
				</ul>
			{/if}
		</section>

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

<MeetingBriefDialog linked={meetings.linked} onclose={closeLinkedMeeting} />
