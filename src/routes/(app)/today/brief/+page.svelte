<script lang="ts">
	/**
	 * The daily brief, first tab on `/today`. The web twin of the phone's
	 * `luminavault://brief`; the chat's "Your brief is ready" link lands here
	 * (`#lib/navigation/deep-links.ts`).
	 *
	 * Not revalidated in the background: a brief is composed once a day, and a
	 * refresh racing an optimistic dismiss would bring the card straight back.
	 */
	import { onMount } from 'svelte';
	import { RefreshCw } from '@lucide/svelte';
	import BriefView from '#lib/components/brief/BriefView.svelte';
	import CommitmentsDialog from '#lib/components/brief/CommitmentsDialog.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { formatBriefDate } from '#lib/brief/brief.js';
	import { BriefState, CommitmentList } from '#lib/brief/brief-state.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';

	const brief = new BriefState({ api: session.api });
	const commitments = new CommitmentList({
		api: session.api,
		// The open-loops card shows open ones; keep it in step with the dialog.
		onchange: () => void brief.loadCommitments()
	});
	let seeAll = $state(false);

	onMount(() => void brief.load());
</script>

<div class="flex flex-col gap-6">
	<PageHeader
		title="Brief"
		description={brief.brief
			? `Your brief for ${formatBriefDate(brief.brief.date)}.`
			: 'A few cards to start the day, and then it ends.'}
	>
		<Button variant="outline" size="sm" onclick={() => (seeAll = true)}>Commitments</Button>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void brief.load()}
			disabled={brief.status === 'loading'}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<section class="mx-auto flex w-full max-w-2xl flex-col gap-3" aria-label="Today's brief">
		<BriefView {brief} onseeall={() => (seeAll = true)} />
	</section>
</div>

<CommitmentsDialog list={commitments} bind:open={seeAll} />
