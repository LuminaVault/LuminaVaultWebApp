<script lang="ts">
	// The playground was reachable only from a button on the router page. It is
	// the same subject seen two ways — how requests are routed, and what a
	// given prompt does across models — so it becomes a tab.
	import { RouteTabs, type RouteTab } from '#lib/components/ui/tabs/index.js';
	import { SHIPPED } from '#lib/shipped-features.js';

	let { children } = $props();

	const tabs: RouteTab[] = [
		{ href: 'router', label: 'Routing', exact: true },
		{ href: 'router/playground', label: 'Playground' }
	];
</script>

<!-- One width for the whole section: tabs that resize the page read as broken.
     96rem is the widest of the two, set by the playground's three columns. -->
<div class="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
	<!-- Without the playground there is only one section, so no tabs. -->
	{#if SHIPPED.multiModelAnswers}
		<RouteTabs {tabs} label="Router sections" />
	{/if}
	{@render children()}
</div>
