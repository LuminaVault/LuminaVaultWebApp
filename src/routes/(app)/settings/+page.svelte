<script lang="ts">
	// Renders from `#lib/settings/sections.js` so this page and the layout rail can
	// no longer disagree about which settings exist.
	import SettingsLinkRow from '#lib/components/settings/SettingsLinkRow.svelte';
	import { installApp } from '#lib/settings/install-app.svelte.js';
	import { visibleSettingsGroups } from '#lib/settings/sections.js';

	const groups = $derived(visibleSettingsGroups(installApp.runningInstalled));
</script>

<div class="flex max-w-2xl flex-col gap-8">
	{#each groups as section (section.group)}
		<section class="flex flex-col gap-2">
			<h2 class="text-sm font-semibold mb-1">{section.group}</h2>
			{#each section.items as item (item.href)}
				<SettingsLinkRow {...item} />
			{/each}
		</section>
	{/each}
</div>
