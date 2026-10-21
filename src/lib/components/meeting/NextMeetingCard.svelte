<script lang="ts">
	/**
	 * "Next meeting" on `/today`: the next timed meeting in the next 12 hours,
	 * with the notes that bear on it. Renders nothing at all until there is a
	 * meeting with at least one matching note, so a day without one looks
	 * exactly like it did before this card existed.
	 */
	import type { NextMeetingState } from '#lib/meeting/meeting-brief-state.svelte.js';
	import MeetingBriefDetails from './MeetingBriefDetails.svelte';

	interface Props {
		meeting: NextMeetingState;
		locale?: string;
	}

	let { meeting, locale }: Props = $props();
</script>

{#if meeting.status === 'shown' && meeting.brief}
	<section
		class="border-border/70 bg-card/40 flex flex-col gap-3 rounded-lg border p-4"
		aria-labelledby="next-meeting-heading"
	>
		<div>
			<h2 id="next-meeting-heading" class="text-base font-semibold">Next meeting</h2>
			<p class="text-muted-foreground mt-1 text-sm">What you've saved that bears on it.</p>
		</div>
		<MeetingBriefDetails brief={meeting.brief} headingId="next-meeting-title" {locale} />
	</section>
{/if}
