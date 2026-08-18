<script lang="ts">
	import { page } from '$app/state';

	let { children } = $props();

	const sections = [
		{ href: '/settings/setup', title: 'Setup with Lumina' },
		{ href: '/settings/connections', title: 'Connections' },
		{ href: '/settings/appearance', title: 'Appearance' },
		{ href: '/settings/chat', title: 'Chat' },
		{ href: '/settings/diagnostics', title: 'Diagnostics' },
		{ href: '/settings/intelligence', title: 'Intelligence' },
		{ href: '/settings/self-improvement', title: 'Self-Improvement' },
		{ href: '/settings/hermes', title: 'Hermes Server' },
		{ href: '/settings/agent-connections', title: 'Agent connections' },
		{ href: '/settings/gateways', title: 'Messaging Gateways' },
		{ href: '/settings/server', title: 'Server Connection' }
	] as const;

	function isActive(href: string): boolean {
		const path = page.url.pathname;
		return path === href || path.startsWith(`${href}/`);
	}
</script>

<div class="mx-auto flex w-full max-w-6xl gap-6">
	<nav
		class="border-border hidden w-56 shrink-0 flex-col gap-1 border-r pr-4 md:flex"
		aria-label="Settings"
	>
		<a
			href="/settings"
			class="rounded-lg px-3 py-2 text-sm font-semibold {page.url.pathname === '/settings'
				? 'bg-muted text-primary'
				: 'text-muted-foreground hover:bg-muted/60'}"
		>
			Overview
		</a>
		{#each sections as section (section.href)}
			<a
				href={section.href}
				class="rounded-lg px-3 py-2 text-sm {isActive(section.href)
					? 'bg-muted text-primary'
					: 'text-muted-foreground hover:bg-muted/60'}"
			>
				{section.title}
			</a>
		{/each}
	</nav>
	<div class="min-w-0 flex-1">
		{@render children()}
	</div>
</div>
