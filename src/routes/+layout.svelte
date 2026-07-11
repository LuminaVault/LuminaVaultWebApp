<script lang="ts">
	import { page } from '$app/state';
	import { locales, localizeHref } from '$lib/paraglide/runtime';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';
	import { Toaster } from '$lib/components/ui/sonner';

	let { children } = $props();

	const localizeCurrentHref = localizeHref as unknown as (
		href: string,
		options: { locale: (typeof locales)[number] }
	) => string;

	function localizedCurrentPath(locale: (typeof locales)[number]): string {
		return localizeCurrentHref(page.url.pathname, { locale });
	}
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>
{@render children()}
<Toaster richColors theme="dark" />

<div style="display:none">
	{#each locales as locale (locale)}
		<a href={localizedCurrentPath(locale)}>{locale}</a>
	{/each}
</div>
