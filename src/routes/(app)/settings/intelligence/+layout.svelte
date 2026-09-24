<script lang="ts">
	// Split at the natural seam: which brain you use, versus the credentials and
	// per-model routing that only matter once you bring your own. The first tab
	// keeps the original URL, so nothing that linked here breaks.
	//
	// The header lives here rather than on each page so the two tabs read as one
	// section rather than two settings that happen to be adjacent.
	import { RouteTabs, type RouteTab } from '#lib/components/ui/tabs/index.js';

	let { children } = $props();

	const tabs: RouteTab[] = [
		{ href: '/settings/intelligence', label: 'Brain', exact: true },
		{ href: '/settings/intelligence/keys', label: 'Keys & models' }
	];
</script>

<div class="flex flex-col gap-6 pb-8">
	<header>
		<p class="lv-kicker mb-2">Your keys / Your models</p>
		<h2 class="lv-display text-2xl font-semibold tracking-tight">Intelligence</h2>
		<p class="text-muted-foreground mt-1 text-sm">
			Use the managed LuminaVault brain, or bring your own provider.
		</p>
	</header>

	<RouteTabs {tabs} label="Intelligence sections" />
	{@render children()}
</div>
