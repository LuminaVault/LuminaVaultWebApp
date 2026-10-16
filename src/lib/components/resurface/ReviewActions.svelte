<script lang="ts">
	/**
	 * Keep / Soon / Later / Never — or a subset of them. The same row on the
	 * Home card, the `/today` list and the `/memories` detail pane.
	 *
	 * Labels are one word; each button's tooltip and accessible description
	 * says what it schedules, so "Soon" is never a guess.
	 */
	import { Button } from '#lib/components/ui/button/index.js';
	import { REVIEW_ACTIONS, type ReviewAction } from '#lib/resurface/resurface.js';

	interface Props {
		/** The group's accessible name, e.g. "When to see this again". */
		label: string;
		onreview: (action: ReviewAction) => void;
		/** Which buttons to show, in the shared order. Default: all four. */
		actions?: readonly ReviewAction[];
		disabled?: boolean;
		/**
		 * Makes the buttons toggles, with this one pressed (`null`: none yet).
		 * Left out, they are plain buttons — the right thing where an answer
		 * moves on to the next memory.
		 */
		chosen?: ReviewAction | null;
	}

	let { label, onreview, actions, disabled = false, chosen }: Props = $props();

	const shown = $derived(
		actions ? REVIEW_ACTIONS.filter((entry) => actions.includes(entry.action)) : REVIEW_ACTIONS
	);
	const uid = $props.id();
</script>

<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
	{#each shown as entry (entry.action)}
		<span id="{uid}-{entry.action}" class="sr-only">{entry.hint}</span>
		<Button
			variant={entry.action === 'kept' ? 'default' : 'outline'}
			size="sm"
			title={entry.hint}
			aria-describedby="{uid}-{entry.action}"
			aria-pressed={chosen === undefined ? undefined : chosen === entry.action}
			{disabled}
			onclick={() => onreview(entry.action)}
		>
			{entry.label}
		</Button>
	{/each}
</div>
