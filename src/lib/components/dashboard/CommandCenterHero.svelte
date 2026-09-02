<script lang="ts">
	import { resolveRoute } from '$lib/navigation/resolve-route';
	import type { Pathname } from '$app/types';
	import BrainCoreSphere from '$lib/components/dashboard/BrainCoreSphere.svelte';
	import MiniForceGraph, { type MiniGraphNode } from '$lib/components/brain/MiniForceGraph.svelte';
	import type { components } from '$lib/types/generated/api';

	type GraphPreviewNodeDTO = components['schemas']['GraphPreviewNodeDTO'];

	let {
		modelName = null,
		providerName = null,
		agentOnline = true,
		networkOnline = true,
		brainHref = '/brain',
		graphPreview = null
	}: {
		modelName?: string | null;
		providerName?: string | null;
		agentOnline?: boolean;
		networkOnline?: boolean;
		brainHref?: Pathname;
		graphPreview?: GraphPreviewNodeDTO[] | null;
	} = $props();

	const isOnline = $derived(agentOnline && networkOnline);
	const displayModel = $derived(
		modelName && modelName.trim().length > 0 ? modelName : 'Default brain'
	);
	const previewNodes = $derived<MiniGraphNode[]>(
		(graphPreview ?? []).map((node) => ({
			id: node.id,
			label: node.label,
			x: node.x,
			y: node.y,
			z: node.z,
			activity: node.activity
		}))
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
			<a href={resolveRoute(brainHref)} class="block" aria-label="Open knowledge graph">
				{#if previewNodes.length > 0}
					<div class="w-56 md:w-64">
						<MiniForceGraph nodes={previewNodes} height={200} />
					</div>
				{:else}
					<BrainCoreSphere size={200} />
				{/if}
			</a>
			<img
				src="/brand/hermie-hero.webp"
				alt=""
				class="pointer-events-none absolute -right-2 -bottom-1 size-16 object-contain drop-shadow-[0_0_16px_rgb(0_212_255/0.4)] md:size-18"
				width="687"
				height="1024"
				loading="lazy"
				decoding="async"
			/>
		</div>

		<div class="space-y-1">
			<p class="text-primary max-w-[18rem] truncate text-sm font-semibold md:text-base">
				{displayModel}
			</p>
			<div
				class="text-muted-foreground flex items-center justify-center gap-2 text-[10px] font-bold tracking-[0.14em]"
			>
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
