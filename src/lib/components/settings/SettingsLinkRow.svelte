<script lang="ts">
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import { isOffsite, offsiteTarget, type SettingsSection } from '#lib/settings/sections.js';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	let {
		href,
		title,
		description,
		onclick,
		external = false

		/** Destination is outside /settings. The glyph says so before the tap. */
	}: {
		href: SettingsSection['href'];
		title: string;
		description?: string;
		external?: boolean;
		onclick?: () => void;
	} = $props();
</script>

<!-- An off-site address goes out as-is, never through resolve(). -->
<a
	href={isOffsite(href) ? href : resolveRoute(href)}
	{...isOffsite(href) ? offsiteTarget(href) : {}}
	{onclick}
	class="border-border/70 bg-card/40 hover:border-primary/30 flex min-h-11 items-center gap-3 rounded-xl border px-4 py-3 transition-colors"
>
	<div class="min-w-0 flex-1">
		<p class="font-medium">{title}</p>
		{#if description}
			<p class="text-muted-foreground mt-0.5 text-sm">{description}</p>
		{/if}
	</div>
	{#if external}
		<ArrowUpRight class="text-muted-foreground size-4 shrink-0" aria-label="Leaves settings" />
	{:else}
		<ChevronRight class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
	{/if}
</a>
