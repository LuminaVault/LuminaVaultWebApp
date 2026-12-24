<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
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
	import { formatDateTime } from '#lib/parity/format.js';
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
	const suggestedActions = $derived(today?.suggestedActions ?? []);
	const achievements = $derived(today?.achievements ?? []);
	const hasAside = $derived(suggestedActions.length > 0 || achievements.length > 0);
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
	<PageHeader title="Today">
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
		<section class="flex flex-col gap-3" aria-labelledby="today-revisit-heading">
			<h2 id="today-revisit-heading" class="text-base font-semibold">To revisit</h2>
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
						<li class="text-muted-foreground text-sm">Nothing to revisit today.</li>
					{/each}
				</ul>
			{/if}
		</section>

		{#if outputs.length > 0 || hasAside}
			<div class="grid gap-6 {outputs.length > 0 && hasAside ? 'lg:grid-cols-[1fr_22rem]' : ''}">
				{#if outputs.length > 0}
					<SectionPanel title="Skill outputs">
						<div class="flex flex-col gap-3">
							{#each outputs as output (output.id)}
								<article class="border-border/70 bg-card/40 rounded-lg border p-4">
									<h3 class="font-medium">{output.headline}</h3>
									<p class="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
										<span>{output.skillName}</span>
										<span>{formatDateTime(output.createdAt)}</span>
									</p>
									<div class="mt-3">
										<MarkdownContent source={output.body} finalized />
									</div>
								</article>
							{/each}
						</div>
					</SectionPanel>
				{/if}

				{#if hasAside}
					<div class="flex flex-col gap-6">
						{#if suggestedActions.length > 0}
							<SectionPanel title="Suggested actions">
								<ul class="flex list-disc flex-col gap-2 pl-5 text-sm">
									{#each suggestedActions as action (action)}
										<li>{action}</li>
									{/each}
								</ul>
							</SectionPanel>
						{/if}

						{#if achievements.length > 0}
							<SectionPanel title="Recent achievements">
								<ul class="flex flex-col gap-3">
									{#each achievements as achievement (achievement.key)}
										<li>
											<p class="text-sm font-medium">{achievement.title}</p>
											{#if achievement.description ?? achievement.tier}
												<p class="text-muted-foreground text-xs">
													{achievement.description ?? achievement.tier}
												</p>
											{/if}
										</li>
									{/each}
								</ul>
							</SectionPanel>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	</StatePanel>
</div>

<MeetingBriefDialog linked={meetings.linked} onclose={closeLinkedMeeting} />
