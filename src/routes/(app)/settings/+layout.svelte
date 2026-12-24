<script lang="ts">
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	// Below md the section list used to be `hidden`, with no replacement, so
	// every sub-page relied on a hand-copied "← Settings" button — and the three
	// gateway detail pages had none, making them dead ends. The layout now owns
	// both: a grouped rail above md, and a sheet picker below it.
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Sheet, SheetContent, SheetHeader, SheetTitle } from '#lib/components/ui/sheet/index.js';
	import {
		currentSettingsSection,
		isOffsite,
		offsiteTarget,
		settingsIsActive,
		visibleSettingsGroups
	} from '#lib/settings/sections.js';
	import { installApp } from '#lib/settings/install-app.svelte.js';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	let { children } = $props();
	let pickerOpen = $state(false);

	const isOverview = $derived(page.url.pathname === '/settings');
	const groups = $derived(visibleSettingsGroups(installApp.runningInstalled));
	const current = $derived(currentSettingsSection(page.url.pathname));
	const currentLabel = $derived(isOverview ? 'All settings' : (current?.title ?? 'Settings'));

	// Names the sub-section in the shell header for all 15 of them at once, so
	// none of the sub-pages needs its own heading.
	setPageTitle(() => (isOverview ? null : current?.title));

	const linkClass =
		'flex items-center justify-between gap-2 rounded-lg px-3 text-sm transition-colors';
</script>

<div class="mx-auto flex w-full max-w-6xl flex-col gap-4 md:flex-row md:gap-6">
	<!-- Phone: one control that both names where you are and moves you. -->
	<div class="md:hidden">
		<Button
			variant="outline"
			class="w-full justify-between"
			aria-haspopup="dialog"
			aria-expanded={pickerOpen}
			onclick={() => (pickerOpen = true)}
		>
			{currentLabel}
			<ChevronDown class="size-4" aria-hidden="true" />
		</Button>
	</div>

	<nav
		class="border-border hidden w-56 shrink-0 flex-col gap-5 border-r pr-4 md:flex"
		aria-label="Settings"
	>
		<a
			href={resolve('settings')}
			aria-current={isOverview ? 'page' : undefined}
			class="{linkClass} py-2 font-semibold {isOverview
				? 'bg-muted text-primary'
				: 'text-muted-foreground hover:bg-muted/60'}"
		>
			Overview
		</a>
		{#each groups as section (section.group)}
			<div class="flex flex-col gap-0.5">
				<p class="text-muted-foreground text-xs font-medium mb-1.5 px-3" data-nav-group>
					{section.group}
				</p>
				{#each section.items as item (item.href)}
					{@const active = !item.external && settingsIsActive(item.href, page.url.pathname)}
					<a
						href={isOffsite(item.href) ? item.href : resolveRoute(item.href)}
						{...isOffsite(item.href) ? offsiteTarget(item.href) : {}}
						aria-current={active ? 'page' : undefined}
						onclick={item.onclick}
						class="{linkClass} py-2 {active
							? 'bg-muted text-primary'
							: 'text-muted-foreground hover:bg-muted/60'}"
					>
						{item.title}
						{#if item.external}
							<ArrowUpRight class="size-3.5 shrink-0 opacity-70" aria-label="Leaves settings" />
						{/if}
					</a>
				{/each}
			</div>
		{/each}
	</nav>

	<div class="min-w-0 flex-1">
		{@render children()}
	</div>
</div>

<Sheet bind:open={pickerOpen}>
	<SheetContent side="bottom" class="max-h-[85dvh] overflow-y-auto">
		<SheetHeader>
			<SheetTitle>Settings</SheetTitle>
		</SheetHeader>
		<nav class="flex flex-col gap-5 px-4 pb-8" aria-label="All settings">
			<a
				href={resolve('settings')}
				aria-current={isOverview ? 'page' : undefined}
				onclick={() => (pickerOpen = false)}
				class="{linkClass} min-h-11 font-semibold {isOverview
					? 'bg-muted text-primary'
					: 'text-muted-foreground'}">Overview</a
			>

			{#each groups as section (section.group)}
				<div class="flex flex-col gap-0.5">
					<p class="text-muted-foreground text-xs font-medium mb-1.5 px-3" data-nav-group>
						{section.group}
					</p>
					{#each section.items as item (item.href)}
						{@const active = !item.external && settingsIsActive(item.href, page.url.pathname)}
						<a
							href={isOffsite(item.href) ? item.href : resolveRoute(item.href)}
							{...isOffsite(item.href) ? offsiteTarget(item.href) : {}}
							aria-current={active ? 'page' : undefined}
							onclick={() => {
								pickerOpen = false;
								item.onclick?.();
							}}
							class="{linkClass} min-h-11 {active
								? 'bg-muted text-primary'
								: 'text-muted-foreground'}"
						>
							{item.title}
							{#if item.external}
								<ArrowUpRight class="size-3.5 shrink-0 opacity-70" aria-label="Leaves settings" />
							{/if}
						</a>
					{/each}
				</div>
			{/each}
		</nav>
	</SheetContent>
</Sheet>
