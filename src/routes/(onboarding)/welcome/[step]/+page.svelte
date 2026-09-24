<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import ChoiceList from '#lib/components/onboarding/ChoiceList.svelte';
	import FunnelShell from '#lib/components/onboarding/FunnelShell.svelte';
	import {
		FUNNEL_CAPTURE_SOURCES,
		FUNNEL_GOALS,
		FUNNEL_PAIN_POINTS,
		FUNNEL_SWIPE_CARDS,
		PAIN_POINT_ANSWERS,
		type FunnelCaptureSourceId,
		type FunnelGoalId,
		type FunnelPainPointId
	} from '#lib/onboarding/choices.js';
	import {
		markFunnelCompleted,
		nextStep,
		previousStep,
		readAnswers,
		writeAnswers,
		type FunnelAnswers
	} from '#lib/onboarding/funnel.js';
	import { createFunnelTelemetry } from '#lib/onboarding/funnel-telemetry.js';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const SOCIAL_PROOF_LINES = [
		"Real corpus — your notes, not a generic model's guess.",
		'Real continuity — it remembers between sessions.',
		'Real voice — SOUL.md mirrors how you write.'
	];

	/**
	 * A writable `$derived`: it seeds itself from storage once and is then
	 * assigned to as the user answers. `readAnswers` has no reactive
	 * dependencies, so it never recomputes over the top of a real answer, and it
	 * swallows the missing-`localStorage` case so this is safe during SSR too.
	 */
	let answers: FunnelAnswers = $derived(readAnswers());

	function update(patch: Partial<FunnelAnswers>) {
		answers = { ...answers, ...patch };
		writeAnswers(answers);
	}

	const funnelTelemetry = createFunnelTelemetry();

	// One view per screen, including arriving by the browser's back button.
	$effect(() => {
		funnelTelemetry.view(data.step);
	});

	/** The final pick on the screen being left, for the question screens. */
	function reportAnswer() {
		if (data.step === 'goal' && answers.goal) funnelTelemetry.answer('goal', answers.goal);
		if (data.step === 'pain-points') funnelTelemetry.answer('pain-points', answers.painPoints);
		if (data.step === 'sources') funnelTelemetry.answer('sources', answers.sources);
	}

	async function advance() {
		reportAnswer();
		funnelTelemetry.advance(data.step);
		const next = nextStep(data.step);
		if (!next) {
			funnelTelemetry.completed();
			markFunnelCompleted();
			await goto(resolve('vault/create'));
			return;
		}
		await goto(resolve(`welcome/${next}`));
	}

	async function back() {
		const previous = previousStep(data.step);
		if (previous) funnelTelemetry.back(data.step);
		if (previous) await goto(resolve(`welcome/${previous}`));
	}

	const onBack = $derived(previousStep(data.step) ? back : undefined);

	/** The answers the user's own pain points earned, not a generic list. */
	const solutions = $derived(
		answers.painPoints
			.filter((id): id is FunnelPainPointId => id in PAIN_POINT_ANSWERS)
			.map((id) => ({ id, text: PAIN_POINT_ANSWERS[id] }))
	);

	// The processing beat is theatre, but it is also where the previous screens'
	// picks would be sent somewhere real later. Keep it short enough not to feel
	// like a hang.
	let processingDone = $state(false);
	$effect(() => {
		if (data.step !== 'processing') return;
		processingDone = false;
		const timer = setTimeout(() => (processingDone = true), 1600);
		return () => clearTimeout(timer);
	});

	let cardIndex = $state(0);
	const currentCard = $derived(FUNNEL_SWIPE_CARDS[cardIndex] ?? null);

	function answerCard(agreed: boolean) {
		const card = currentCard;
		if (!card) return;
		funnelTelemetry.swipe(card.id, agreed);
		if (agreed) update({ agreedCards: [...answers.agreedCards, card.id] });
		cardIndex += 1;
	}
</script>

{#if data.step === 'welcome'}
	<FunnelShell
		step={data.step}
		title="Give your AI a real brain."
		subtitle="Your vault. Your models. Your infra. One Lumina."
		actionLabel="Show me how →"
		onAction={advance}
	>
		<img
			src="/brand/onboarding-mascot.webp"
			alt=""
			class="mx-auto h-auto w-48"
			width="192"
			height="192"
			decoding="async"
		/>
	</FunnelShell>
{:else if data.step === 'goal'}
	<FunnelShell
		step={data.step}
		title="What should Lumina help you with first?"
		subtitle="One pick. You can change later."
		actionLabel="Continue"
		actionDisabled={!answers.goal}
		onAction={advance}
		{onBack}
	>
		<ChoiceList
			label="What should Lumina help you with first?"
			mode="single"
			choices={FUNNEL_GOALS}
			selected={answers.goal ? [answers.goal as FunnelGoalId] : []}
			onChange={(selected) => update({ goal: selected[0] ?? null })}
		/>
	</FunnelShell>
{:else if data.step === 'pain-points'}
	<FunnelShell
		step={data.step}
		title="What's tripping you up right now?"
		subtitle="Pick as many as feel true."
		actionLabel="Continue"
		actionDisabled={answers.painPoints.length === 0}
		onAction={advance}
		{onBack}
	>
		<ChoiceList
			label="What's tripping you up right now?"
			mode="multi"
			choices={FUNNEL_PAIN_POINTS}
			selected={answers.painPoints as FunnelPainPointId[]}
			onChange={(selected) => update({ painPoints: selected })}
		/>
	</FunnelShell>
{:else if data.step === 'social-proof'}
	<FunnelShell
		step={data.step}
		title="Researchers, founders, and writers are already moving in."
		subtitle="Real corpus. Real continuity. Real voice."
		actionLabel="Continue"
		onAction={advance}
		{onBack}
	>
		<ul class="flex flex-col gap-3">
			{#each SOCIAL_PROOF_LINES as line (line)}
				<li class="border-border/80 bg-card/40 rounded-2xl border px-4 py-3 text-sm">{line}</li>
			{/each}
		</ul>
	</FunnelShell>
{:else if data.step === 'swipe'}
	<FunnelShell
		step={data.step}
		title="Swipe right on what feels true."
		subtitle="Left to dismiss."
		actionLabel={currentCard ? undefined : 'Continue'}
		onAction={advance}
		{onBack}
	>
		{#if currentCard}
			<div class="border-border/80 bg-card/60 rounded-3xl border p-6">
				<p class="text-lg leading-relaxed text-balance">{currentCard.statement}</p>
			</div>
			<div class="mt-6 flex gap-3">
				<Button variant="outline" class="flex-1" onclick={() => answerCard(false)}>Not me</Button>
				<Button class="flex-1" onclick={() => answerCard(true)}>That's me</Button>
			</div>
		{:else}
			<p class="text-muted-foreground text-sm">Got it. Pulling those into your Lumina view…</p>
		{/if}
	</FunnelShell>
{:else if data.step === 'solution'}
	<FunnelShell
		step={data.step}
		title="Lumina handles all of that."
		subtitle={solutions.length > 0
			? 'Specifically, the things you said —'
			: 'Here is what that looks like in practice.'}
		actionLabel="Show me more"
		onAction={advance}
		{onBack}
	>
		<ul class="flex flex-col gap-3">
			{#each solutions as solution (solution.id)}
				<li class="border-border/80 bg-card/40 rounded-2xl border px-4 py-3 text-sm">
					{solution.text}
				</li>
			{:else}
				<li class="border-border/80 bg-card/40 rounded-2xl border px-4 py-3 text-sm">
					Lumina remembers every capture. Persistent across sessions, automatically.
				</li>
			{/each}
		</ul>
	</FunnelShell>
{:else if data.step === 'sources'}
	<FunnelShell
		step={data.step}
		title="What should flow into your vault?"
		subtitle="Pick what you actually use."
		actionLabel="Continue"
		actionDisabled={answers.sources.length === 0}
		onAction={advance}
		{onBack}
	>
		<ChoiceList
			label="What should flow into your vault?"
			mode="multi"
			choices={FUNNEL_CAPTURE_SOURCES}
			selected={answers.sources as FunnelCaptureSourceId[]}
			onChange={(selected) => update({ sources: selected })}
		/>
	</FunnelShell>
{:else if data.step === 'processing'}
	<FunnelShell
		step={data.step}
		title="Building your first Lumina query…"
		subtitle="Hermie is wiring your picks into your vault."
		actionLabel={processingDone ? 'Continue' : undefined}
		onAction={advance}
	>
		<div class="flex justify-center py-6" aria-live="polite">
			<p class="text-muted-foreground text-sm">
				{processingDone ? 'Done — Lumina has what it needs.' : 'Working…'}
			</p>
		</div>
	</FunnelShell>
{:else}
	<FunnelShell
		step={data.step}
		title="Here's what Lumina has to work with."
		subtitle="You can change any of it later in Settings."
		actionLabel="Create my vault →"
		onAction={advance}
		{onBack}
	>
		<dl class="flex flex-col gap-3 text-sm">
			<div class="border-border/80 bg-card/40 rounded-2xl border px-4 py-3">
				<dt class="text-muted-foreground">First goal</dt>
				<dd class="mt-1 font-medium">
					{FUNNEL_GOALS.find((goal) => goal.id === answers.goal)?.label ?? 'Not set'}
				</dd>
			</div>
			<div class="border-border/80 bg-card/40 rounded-2xl border px-4 py-3">
				<dt class="text-muted-foreground">Getting in the way</dt>
				<dd class="mt-1 font-medium">{answers.painPoints.length} picked</dd>
			</div>
			<div class="border-border/80 bg-card/40 rounded-2xl border px-4 py-3">
				<dt class="text-muted-foreground">Flowing into the vault</dt>
				<dd class="mt-1 font-medium">{answers.sources.length} sources</dd>
			</div>
		</dl>
	</FunnelShell>
{/if}
