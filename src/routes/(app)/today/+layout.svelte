<script lang="ts">
	// Achievements and Health used to be top-level routes. They are both
	// readings of the same day, so they sit alongside the daily review rather
	// than competing with it in the sidebar. Old paths 308 to these.
	//
	// The brief comes first but is its own route, not the index: `/today`
	// stays the review, so every link and the `?learned=1` deep link that
	// already point there keep landing where they did.
	import { RouteTabs, type RouteTab } from '#lib/components/ui/tabs/index.js';

	let { children } = $props();

	const tabs: RouteTab[] = [
		{ href: 'today/brief', label: 'Brief' },
		{ href: 'today', label: 'Review', exact: true },
		{ href: 'today/achievements', label: 'Achievements' },
		{ href: 'today/health', label: 'Health' }
	];
</script>

<div class="mx-auto flex w-full max-w-6xl flex-col gap-5">
	<RouteTabs {tabs} label="Today sections" />
	{@render children()}
</div>
