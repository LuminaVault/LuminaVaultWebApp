<script lang="ts">
	/**
	 * `/today?meeting=<id>`: one meeting's brief, opened from the pre-meeting
	 * push's `luminavault://meeting/<id>` (rewritten in chat) or a pasted link.
	 * Unlike the card it shows whatever the server says, including "nothing
	 * matches yet" and a meeting that is gone.
	 */
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { MEETING_BRIEF_FAILED, MEETING_BRIEF_MISSING } from '#lib/meeting/meeting-brief.js';
	import type { LinkedMeetingState } from '#lib/meeting/meeting-brief-state.svelte.js';
	import MeetingBriefDetails from './MeetingBriefDetails.svelte';

	interface Props {
		linked: LinkedMeetingState;
		onclose: () => void;
		locale?: string;
	}

	let { linked, onclose, locale }: Props = $props();

	const title = $derived(
		linked.status === 'loaded' && linked.brief ? linked.brief.event.title : 'Meeting brief'
	);
</script>

<Dialog.Root
	open={linked.isOpen}
	onOpenChange={(open) => {
		if (!open) onclose();
	}}
>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{title}</Dialog.Title>
			<Dialog.Description>Your notes for this meeting.</Dialog.Description>
		</Dialog.Header>
		{#if linked.status === 'loading'}
			<p class="text-muted-foreground text-sm">Loading the brief…</p>
		{:else if linked.status === 'missing'}
			<p class="text-muted-foreground text-sm">{MEETING_BRIEF_MISSING}</p>
		{:else if linked.status === 'failed'}
			<p class="text-muted-foreground text-sm">{MEETING_BRIEF_FAILED}</p>
		{:else if linked.status === 'loaded' && linked.brief}
			<MeetingBriefDetails brief={linked.brief} showTitle={false} {locale} />
		{/if}
	</Dialog.Content>
</Dialog.Root>
