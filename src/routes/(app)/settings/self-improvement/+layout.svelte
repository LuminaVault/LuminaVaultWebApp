<script lang="ts">
	// Split at the natural seam: configuring what Lumina is allowed to change,
	// versus reviewing what it has proposed and already done. The first tab
	// keeps the original URL, so nothing that linked here breaks.
	import { page } from '$app/state';
	import { RouteTabs, type RouteTab } from '#lib/components/ui/tabs/index.js';

	let { children } = $props();

	const tabs: RouteTab[] = [
		{ href: '/settings/self-improvement', label: 'Curator', exact: true },
		{ href: '/settings/self-improvement/reviews', label: 'Reviews' }
	];

	const blurb = $derived(
		page.url.pathname.endsWith('/reviews')
			? 'Patches waiting on you, and a record of every run.'
			: 'Choose what Lumina may tidy up on its own. Nothing reaches your vault without approval.'
	);
</script>

<div class="flex max-w-4xl flex-col gap-6 pb-8">
	<header>
		<p class="lv-kicker mb-2">Curation / Review</p>
		<h2 class="lv-display text-2xl font-semibold tracking-tight">Self-improvement</h2>
		<p class="text-muted-foreground mt-1 text-sm">{blurb}</p>
	</header>

	<RouteTabs {tabs} label="Self-improvement sections" />
	{@render children()}
</div>
