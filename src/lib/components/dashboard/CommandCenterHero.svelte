<script lang="ts">
	import BrainCoreSphere from '$lib/components/dashboard/BrainCoreSphere.svelte';

	let {
		modelName = null,
		providerName = null,
		agentOnline = true,
		networkOnline = true,
		brainHref = '/brain'
	}: {
		modelName?: string | null;
		providerName?: string | null;
		agentOnline?: boolean;
		networkOnline?: boolean;
		brainHref?: string;
	} = $props();

	const isOnline = $derived(agentOnline && networkOnline);
	const displayModel = $derived(
		modelName && modelName.trim().length > 0 ? modelName : 'Default brain'
	);
</script>

<section class="lv-glass-card relative overflow-hidden p-5 md:p-6">
	<div
		class="pointer-events-none absolute inset-0 opacity-70"
		style="background:
			radial-gradient(ellipse 70% 60% at 50% 40%, rgb(0 212 255 / 0.12), transparent),
			radial-gradient(ellipse 50% 40% at 80% 80%, rgb(139 92 246 / 0.1), transparent);"
	></div>

	<div class="relative flex flex-col items-center gap-3 text-center">
		<p class="text-muted-foreground text-[11px] font-bold tracking-[0.24em]">LUMINA COMMAND</p>

		<div class="relative">
			<a href={brainHref} class="block" aria-label="Open knowledge graph">
				<BrainCoreSphere size={200} />
			</a>
			<img
				src="/brand/hermie-hero.webp"
				alt=""
				class="pointer-events-none absolute -right-2 -bottom-1 size-16 drop-shadow-[0_0_16px_rgb(0_212_255/0.4)] md:size-18"
			/>
		</div>

		<div class="space-y-1">
			<p class="text-primary max-w-[18rem] truncate text-sm font-semibold md:text-base">
				{displayModel}
			</p>
			<div class="text-muted-foreground flex items-center justify-center gap-2 text-[10px] font-bold tracking-[0.14em]">
				<span
					class="inline-block size-1.5 rounded-full {isOnline
						? 'bg-emerald-400 shadow-[0_0_8px_rgb(52_211_153)]'
						: 'bg-muted-foreground'}"
				></span>
				{isOnline ? 'AGENT CORE · ONLINE' : 'AGENT CORE · OFFLINE'}
			</div>
			{#if providerName}
				<p class="text-muted-foreground/80 font-mono text-[10px] tracking-wide uppercase">
					{providerName}
				</p>
			{/if}
		</div>
	</div>
</section>
