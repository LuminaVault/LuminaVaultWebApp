<script lang="ts">
	import SettingsLinkRow from '$lib/components/settings/SettingsLinkRow.svelte';

	const links = [
		{
			href: '/settings/soul',
			title: 'Personality',
			description: 'Edit SOUL.md, the agent identity used by chat and automation.'
		},
		{
			href: '/settings/intelligence',
			title: 'Intelligence',
			description: 'Managed brain vs bring-your-own LLM keys and models.'
		},
		{
			href: '/settings/hermes',
			title: 'Hermes Server',
			description: 'Connect a self-hosted Hermes gateway or use managed default.'
		},
		{
			href: '/settings/gateways',
			title: 'Messaging Gateways',
			description: 'Telegram, Discord, Slack, WhatsApp, and more.'
		},
		{
			href: '/settings/plugins',
			title: 'Plugins',
			description: 'Catalog and installed Hermes connectors, skills, and memory extensions.'
		},
		{
			href: '/settings/data-access',
			title: 'Data Access',
			description: 'Server-side consent for native data sources and sync mirrors.'
		},
		{
			href: '/settings/notifications',
			title: 'Notifications',
			description: 'APNS category preferences for chat, nudges, and digests.'
		},
		{
			href: '/settings/server',
			title: 'Server Connection',
			description: 'Override API base URL and probe /health before signing in again.'
		}
	] as const;
</script>

<div class="mx-auto flex max-w-2xl flex-col gap-6">
	<header>
		<h1 class="text-2xl font-semibold tracking-tight">Settings</h1>
		<p class="text-muted-foreground mt-1 text-sm">
			Configure agent identity, intelligence, Hermes, gateways, plugins, data access, and server connection.
		</p>
	</header>

	<div class="flex flex-col gap-2">
		{#each links as link (link.href)}
			<SettingsLinkRow {...link} />
		{/each}
	</div>
</div>
