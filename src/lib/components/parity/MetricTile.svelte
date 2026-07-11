<script lang="ts">
	let {
		label,
		value,
		hint
	}: {
		label: string;
		value: string | number;
		hint?: string;
	} = $props();
</script>

<div class="border-border/70 bg-card/50 rounded-lg border p-4">
	<p class="text-muted-foreground text-xs">{label}</p>
	<p class="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
	{#if hint}
		<p class="text-muted-foreground mt-1 text-xs">{hint}</p>
	{/if}
</div>
