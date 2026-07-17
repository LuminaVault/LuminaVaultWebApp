<script lang="ts">
	type Action = {
		href?: string;
		label: string;
		number: string;
		onclick?: () => void;
	};

	let { actions }: { actions: Action[] } = $props();
</script>

<section class="lv-glass-card p-5">
	<p class="text-primary mb-3 text-[11px] font-bold tracking-[0.16em]">COMMAND DECK</p>
	<div class="flex flex-col gap-2">
		{#each actions as action (action.number + action.label)}
			{#if action.href}
				<a
					href={action.href}
					class="border-border/60 bg-muted/30 hover:border-primary/40 hover:lv-glow-cyan flex items-center justify-between rounded-lg border px-3 py-2.5 transition-all"
				>
					<span class="text-sm font-semibold">{action.label}</span>
					<span class="text-muted-foreground font-mono text-[11px] font-bold">{action.number}</span>
				</a>
			{:else}
				<button
					type="button"
					class="border-border/60 bg-muted/30 hover:border-primary/40 hover:lv-glow-cyan flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-all"
					onclick={action.onclick}
				>
					<span class="text-sm font-semibold">{action.label}</span>
					<span class="text-muted-foreground font-mono text-[11px] font-bold">{action.number}</span>
				</button>
			{/if}
		{/each}
	</div>
</section>
