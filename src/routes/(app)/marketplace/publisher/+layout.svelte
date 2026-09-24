<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { resolve } from '$app/paths';
	// Three tabs for three jobs: become a publisher, ship a package, see how
	// review went. The single 380-line page put all three on top of each other,
	// with the submit form only appearing once you were verified and the
	// history hanging off the bottom.
	import { onMount } from 'svelte';
	import { RouteTabs, type RouteTab } from '#lib/components/ui/tabs/index.js';
	import { publisherStore } from '#lib/marketplace/publisher-store.svelte.js';

	let { children } = $props();

	onMount(() => {
		if (!publisherStore.loaded) void publisherStore.load();
	});

	const tabs: RouteTab[] = [
		{ href: '/marketplace/publisher', label: 'Profile', exact: true },
		{ href: '/marketplace/publisher/submit', label: 'Submit a package' },
		{ href: '/marketplace/publisher/submissions', label: 'Submissions' }
	];

	setPageTitle(() => 'Publisher');
</script>

<svelte:head><title>Publisher dashboard - LuminaVault</title></svelte:head>

<div class="mx-auto flex w-full max-w-5xl flex-col gap-6 pb-12">
	<header>
		<a class="text-primary text-sm hover:underline" href={resolve('marketplace')}>Marketplace</a>

		<h2 class="lv-display mt-2 text-3xl tracking-tight">Publisher dashboard</h2>
		<p class="text-muted-foreground mt-2 max-w-2xl text-sm">
			Submit free skills, workflows, and sandboxed tools for review.
		</p>
	</header>

	<RouteTabs {tabs} label="Publisher sections" />
	{@render children()}
</div>
