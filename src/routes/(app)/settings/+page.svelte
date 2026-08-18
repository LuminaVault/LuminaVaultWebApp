<script lang="ts">
	import SettingsLinkRow from '$lib/components/settings/SettingsLinkRow.svelte';

	const links = [
		{
			href: '/settings/setup',
			title: 'Setup with Lumina',
			description: 'Ask the agent to connect Claude, Codex, Hermes, or anything else.'
		},
		{
			href: '/settings/connections',
			title: 'Connections',
			description: 'Live status for providers, Hermes, gateways, accounts, plugins, and server.'
		},
		{
			href: '/settings/appearance',
			title: 'Appearance',
			description: 'Theme mode for this browser.'
		},
		{
			href: '/settings/chat',
			title: 'Chat',
			description: 'Conversation behavior and composer preferences.'
		},
		{
			href: '/settings/diagnostics',
			title: 'Diagnostics',
			description: 'Test every connection and review recent connection events.'
		},
		{
			href: '/settings/intelligence',
			title: 'Intelligence',
			description: 'Managed brain vs bring-your-own LLM keys and models.'
		},
		{
			href: '/settings/self-improvement',
			title: 'Self-Improvement',
			description:
				'Weekly curator, conservative SOUL reviews, protected skills, reports, and rollback.'
		},
		{
			href: '/router',
			title: 'Cerberus Router',
			description: 'Routing profiles, task rules, budgets, and model performance.'
		},
		{
			href: '/settings/hermes',
			title: 'Hermes Server',
			description: 'Connect a self-hosted Hermes gateway or use managed default.'
		},
		{
			href: '/settings/agent-connections',
			title: 'Agent connections',
			description: 'Keys so Claude Code, Codex, or Hermes can search this vault over MCP.'
		},
		{
			href: '/settings/gateways',
			title: 'Messaging Gateways',
			description: 'Telegram, Discord, Slack, WhatsApp, and more.'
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
			Daily controls first, advanced setup underneath.
		</p>
	</header>

	<div class="flex flex-col gap-2">
		{#each links as link (link.href)}
			<SettingsLinkRow {...link} />
		{/each}
	</div>
</div>
