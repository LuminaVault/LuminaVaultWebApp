<script lang="ts">
	import { page } from '$app/state';
	import { locales, localizeHref } from '$lib/paraglide/runtime';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';
	import { Toaster } from '$lib/components/ui/sonner';
	import { ModeWatcher } from 'mode-watcher';

	let { children } = $props();
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>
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
