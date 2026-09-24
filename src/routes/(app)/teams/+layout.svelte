<script lang="ts">
	// Boards was a top-level route with a single inbound link from the sidebar,
	// and Activity was reachable only from a text link inside the Teams page.
	// Both are views of the same shared vault, so they become tabs of it.
	import { RouteTabs, type RouteTab } from '#lib/components/ui/tabs/index.js';

	let { children } = $props();

	const tabs: RouteTab[] = [
		{ href: '/teams', label: 'Members', exact: true },
		{ href: '/teams/boards', label: 'Boards' },
		{ href: '/teams/activity', label: 'Activity' }
	];
</script>

<!-- One width for the whole section: tabs that resize the page read as broken.
     7xl is the widest of the three, set by the board. -->
<div class="mx-auto flex w-full max-w-7xl flex-col gap-5">
	<RouteTabs {tabs} label="Teams sections" />
	{@render children()}
</div>
