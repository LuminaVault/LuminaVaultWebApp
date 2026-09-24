<script lang="ts" module>
	import type { Path } from '$app/types';

	export interface RouteTab {
		/** A route of this app, checked against the generated route tree. */
		href: Path;
		label: string;
		/** Exact match only. Use for a parent whose children are sibling tabs. */
		exact?: boolean;
	}
</script>

<script lang="ts">
	// A tab strip whose tabs are routes rather than client-side panels.
	//
	// bits-ui's Tabs models a widget that swaps panels in place: its triggers
	// carry `role="tab"` and an `aria-controls` pointing at a `tabpanel` that
	// does not exist when the "panel" is a separate page. So this renders real
	// links in a `<nav>` and marks the current one with `aria-current`, while
	// wearing `tabsListVariants` and `tabsTriggerClass` so it is visually the
	// same control. One implementation for every route-level tab strip.
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import { page } from '$app/state';
	import { cn } from '#lib/utils.js';
	import { tabsListVariants } from './tabs-list.svelte';
	import { tabsTriggerClass } from './tabs-trigger.svelte';

	let {
		tabs,
		label,
		class: className

		/** Names the strip for assistive tech, e.g. "Today sections". */
	}: { tabs: RouteTab[]; label: string; class?: string } = $props();

	function isActive(tab: RouteTab): boolean {
		const path = page.url.pathname;
		// `Path` has no leading slash (SvelteKit 3); `pathname` does.
		const route = `/${tab.href}`;
		return tab.exact ? path === route : path === route || path.startsWith(`${route}/`);
	}
</script>

<nav
	aria-label={label}
	data-slot="tabs"
	data-orientation="horizontal"
	class="group/tabs flex flex-col gap-2"
>
	<div
		data-slot="tabs-list"
		data-variant="line"
		class={cn(tabsListVariants({ variant: 'line' }), 'h-8 max-w-full overflow-x-auto', className)}
	>
		{#each tabs as tab (tab.href)}
			{@const active = isActive(tab)}
			<a
				href={resolveRoute(tab.href)}
				data-slot="tabs-trigger"
				data-active={active ? '' : undefined}
				aria-current={active ? 'page' : undefined}
				class={cn(...tabsTriggerClass, 'px-3')}
			>
				{tab.label}
			</a>
		{/each}
	</div>
</nav>
