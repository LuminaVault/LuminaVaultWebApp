<script lang="ts">
	let {
		skills = [],
		skillsCount = null,
		loading = false,
		href = '/skills'
	}: {
		skills?: string[];
		skillsCount?: number | null;
		loading?: boolean;
		href?: string;
	} = $props();
</script>

<section class="lv-glass-card p-5">
	<div class="mb-3 flex items-center justify-between gap-2">
		<p class="text-primary text-[11px] font-bold tracking-[0.16em]">SKILLS</p>
		<div class="flex items-center gap-2">
			{#if skillsCount != null}
				<span class="text-muted-foreground font-mono text-xs font-bold">{skillsCount}</span>
			{/if}
			<a href={href} class="text-primary text-xs font-semibold">See all</a>
		</div>
	</div>

	{#if loading}
		<div class="flex flex-wrap gap-2 animate-pulse">
			<div class="bg-muted/40 h-7 w-16 rounded-full"></div>
			<div class="bg-muted/40 h-7 w-20 rounded-full"></div>
			<div class="bg-muted/40 h-7 w-14 rounded-full"></div>
		</div>
	{:else if skills.length === 0}
		<p class="text-muted-foreground text-sm">No skills yet — create one.</p>
	{:else}
		<div class="flex flex-wrap gap-2">
			{#each skills as name (name)}
				<span
					class="border-primary/30 bg-primary/10 text-primary rounded-full border px-2.5 py-1 text-xs font-semibold"
				>
					{name}
				</span>
			{/each}
		</div>
	{/if}
</section>
