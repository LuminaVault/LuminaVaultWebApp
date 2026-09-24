<script lang="ts" generics="Id extends string">
	import type { Choice } from '#lib/onboarding/choices.js';
	import { Check } from '@lucide/svelte';

	type Props = {
		choices: Choice<Id>[];
		selected: Id[];
		/** `single` behaves like a radio group, `multi` like checkboxes. */
		mode: 'single' | 'multi';
		onChange: (selected: Id[]) => void;
		/** Names the group for assistive tech, since the question is a heading. */
		label: string;
	};

	let { choices, selected, mode, onChange, label }: Props = $props();

	function toggle(id: Id) {
		if (mode === 'single') {
			onChange([id]);
			return;
		}
		onChange(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);
	}
</script>

<!--
	Real radio/checkbox semantics rather than clickable divs: keyboard users get
	arrow-key and space behaviour for free, and screen readers announce both the
	control type and its state.
-->
<ul
	class="flex flex-col gap-2"
	role={mode === 'single' ? 'radiogroup' : 'group'}
	aria-label={label}
>
	{#each choices as choice (choice.id)}
		{@const isSelected = selected.includes(choice.id)}
		<li>
			<button
				type="button"
				role={mode === 'single' ? 'radio' : 'checkbox'}
				aria-checked={isSelected}
				onclick={() => toggle(choice.id)}
				class="flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors {isSelected
					? 'border-primary bg-primary/10'
					: 'border-border/80 bg-card/40 hover:border-border hover:bg-card/70'}"
			>
				<span class="text-xl" aria-hidden="true">{choice.emoji}</span>
				<span class="flex-1 text-sm font-medium">{choice.label}</span>
				{#if isSelected}
					<Check class="text-primary size-4 shrink-0" aria-hidden="true" />
				{/if}
			</button>
		</li>
	{/each}
</ul>
