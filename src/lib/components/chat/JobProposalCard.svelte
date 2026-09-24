<script lang="ts">
	/*
	 * The Muse contract's standing-task card: agent-bubble fill, a small
	 * uppercase caption, the title, the schedule in words, one spec line, and
	 * "Not now" / "Confirm". Deliberately quiet — it reads as something Hermie
	 * said, not as a banner. Mirrors iOS `MuseProposalCard`.
	 */
	import { Clock } from '@lucide/svelte';
	import { scheduleText } from '#lib/chat/cron-text.js';
	import type { JobProposal } from '#lib/chat/standing-task.js';
	import { slideInX } from '#lib/motion.js';

	let {
		proposal,
		busy = false,
		error = null,
		onConfirm,
		onDismiss
	}: {
		proposal: JobProposal;
		busy?: boolean;
		error?: string | null;
		onConfirm: () => void;
		onDismiss: () => void;
	} = $props();

	const title = $derived(proposal.title?.trim() || 'Make this a standing task?');
	const schedule = $derived(scheduleText(proposal.cron, proposal.scheduleHuman));
	const spec = $derived(proposal.spec?.trim() ?? '');
</script>

<section
	class="job-card bg-muse-agent-bubble text-muse-text flex w-full max-w-[94%] flex-col gap-2 self-start rounded-2xl p-4"
	aria-label="Standing task suggestion"
	data-testid="job-proposal-card"
	transition:slideInX={{ x: -22, delay: 20 }}
>
	<p class="text-muse-text-secondary text-[11px] font-semibold tracking-[0.08em] uppercase">
		Standing task
	</p>
	<h3 class="job-card-title">{title}</h3>
	{#if schedule}
		<p class="flex items-center gap-1.5 text-sm">
			<Clock class="size-4 shrink-0" aria-hidden="true" />
			<span>{schedule}</span>
		</p>
	{/if}
	{#if spec}
		<p class="text-muse-text-secondary line-clamp-2 text-[13px] leading-snug">{spec}</p>
	{/if}
	{#if error}
		<p class="text-destructive text-[13px]" role="alert">{error}</p>
	{/if}
	<div class="mt-1 flex items-center justify-end gap-2">
		<button
			type="button"
			class="bg-muse-pill text-muse-text min-h-11 rounded-full px-4 text-sm font-medium disabled:opacity-60"
			disabled={busy}
			onclick={onDismiss}
		>
			Not now
		</button>
		<button
			type="button"
			class="bg-muse-user-bubble text-muse-user-text min-h-11 rounded-full px-4 text-sm font-semibold disabled:opacity-60"
			disabled={busy}
			aria-busy={busy}
			onclick={onConfirm}
		>
			{busy ? 'Creating…' : 'Confirm'}
		</button>
	</div>
</section>

<style>
	/* Light mode only: the agent fill on the near-white canvas needs an edge. */
	.job-card {
		box-shadow: inset 0 0 0 1px var(--muse-agent-bubble-stroke);
	}

	/* The contract's title is body type, 15/600 — not the global serif h3,
	   which as an unlayered rule would also beat a Tailwind size utility. */
	.job-card-title {
		font-family: var(--lv-font-body);
		font-size: 15px;
		font-weight: 600;
		line-height: 1.35;
		letter-spacing: normal;
	}
</style>
