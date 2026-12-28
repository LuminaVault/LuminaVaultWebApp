<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { locales, localizeHref } from '#lib/paraglide/runtime.js';
	import { OG_IMAGE_PATH, absoluteUrl } from '#lib/brand/site.js';
	import './layout.css';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import { ModeWatcher } from 'mode-watcher';
	import { telemetry } from '#lib/telemetry/posthog.js';
	import { installApp } from '#lib/settings/install-app.svelte.js';
	import { onMount } from 'svelte';

	let { children } = $props();

	// On every page: the browser offers its install prompt once, wherever you are.
	onMount(() => installApp.start());

	// One `$pageview` per client-side navigation, including the first load
	// (`afterNavigate` runs once on mount). The wrapper is a no-op during SSR
	// and when `PUBLIC_POSTHOG_KEY` is empty, and loads the SDK lazily.
	afterNavigate(({ shallow }) => {
		if (shallow) return;

		// Tells the script in `app.html` to stop watching for scripts that fail to
		// load. A 500 here can be exactly that: a page whose script did not arrive.
		if (page.status < 500) window.lvAppStarted?.();

		telemetry.capture('$pageview');
	});
</script>

<svelte:head>
	<link rel="icon" href="/icons/pwa-192.png" />
	<link rel="canonical" href={absoluteUrl(page.url.pathname)} />
	<meta property="og:url" content={absoluteUrl(page.url.pathname)} />
	<meta property="og:image" content={absoluteUrl(OG_IMAGE_PATH)} />
	<meta name="twitter:image" content={absoluteUrl(OG_IMAGE_PATH)} />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>
<ModeWatcher defaultMode="dark" />
{@render children()}
<Toaster richColors />

<!--
	Hidden alternates so crawlers can discover the localized copies of whatever
	page is rendering. Paraglide owns the locale prefix in these hrefs, which is
	applied by its own hook and is therefore not part of SvelteKit's route tree —
	`resolve()` cannot express `/es/…`, so the rule is disabled for this one link
	and nowhere else.
-->
<div style="display:none">
	{#each locales as locale (locale)}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		<a href={localizeHref(page.url.pathname, { locale })}>{locale}</a>
	{/each}
</div>
