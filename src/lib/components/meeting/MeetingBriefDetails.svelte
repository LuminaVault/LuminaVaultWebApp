<script lang="ts">
	/**
	 * One meeting's brief: when, who, why these notes, and the notes. Shared by
	 * the "Next meeting" card and the `/today?meeting=<id>` dialog.
	 */
	import { resolve } from '$app/paths';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import {
		attendeesSummary,
		formatMeetingTime,
		type MeetingBrief
	} from '#lib/meeting/meeting-brief.js';

	interface Props {
		brief: MeetingBrief;
		/** Shown when the title isn't a heading of its own (the dialog has one). */
		showTitle?: boolean;
		headingId?: string;
		locale?: string;
	}

	let { brief, showTitle = true, headingId, locale }: Props = $props();

	const when = $derived(
		[formatMeetingTime(brief.event, locale), brief.event.location].filter(Boolean).join(' · ')
	);
	const who = $derived(attendeesSummary(brief.event.attendees));
</script>

<div class="flex flex-col gap-3">
	<div class="flex flex-col gap-1">
		{#if showTitle}
			<h3 id={headingId} class="font-medium">{brief.event.title}</h3>
		{/if}
		{#if when}
			<p class="text-muted-foreground text-xs">{when}</p>
		{/if}
		{#if who}
			<p class="text-muted-foreground text-xs">With {who}</p>
		{/if}
	</div>
	<p class="text-sm">{brief.why}</p>
	{#if brief.memories.length > 0}
		<ul class="flex flex-col gap-2" aria-label="Notes for {brief.event.title}">
			{#each brief.memories as memory (memory.id)}
				<li class="border-border/70 bg-card/40 flex items-start gap-2 rounded-lg border p-3">
					<a
						href={resolve(`memories?memory=${encodeURIComponent(memory.id)}`)}
						class="hover:text-primary line-clamp-2 min-w-0 flex-1 text-sm"
					>
						{memory.snippet}
					</a>
					{#if memory.kind}
						<Badge variant="outline" class="shrink-0 capitalize">{memory.kind}</Badge>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
