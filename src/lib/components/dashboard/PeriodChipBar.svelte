<script lang="ts">
	type Period = 'today' | 'yesterday' | 'week' | 'month';

	let {
		period,
		onchange
	}: {
		period: Period;
		onchange: (next: Period) => void;
	} = $props();

	const chips: { id: Period; label: string }[] = [
		{ id: 'today', label: 'Today' },
		{ id: 'yesterday', label: 'Yesterday' },
		{ id: 'week', label: 'Week' },
		{ id: 'month', label: 'Month' }
	];
</script>

<div class="flex flex-wrap gap-2" role="tablist" aria-label="Time period">
	{#each chips as chip (chip.id)}
		<button
			type="button"
			role="tab"
			aria-selected={period === chip.id}
			class="rounded-full border px-3 py-1 text-xs font-semibold tracking-wide uppercase transition-colors {period ===
			chip.id
				? 'border-primary bg-primary/15 text-primary'
				: 'border-border text-muted-foreground hover:border-primary/40'}"
			onclick={() => onchange(chip.id)}
		>
			{chip.label}
		</button>
	{/each}
</div>
