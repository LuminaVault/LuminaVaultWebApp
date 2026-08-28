<script lang="ts">
	import { resolve } from '$app/paths';
	import { BRAND } from '$lib/brand/copy';

	// Section ids rather than whole hrefs: these are in-page anchors to sections
	// of the landing page itself, and holding the id lets the markup write the
	// `#` literally, which is both clearer and what static analysis can see.
	const links = [
		{ hash: 'pipeline', label: 'How it works' },
		{ hash: 'gateways', label: 'Gateways' },
		{ hash: 'brain', label: 'Constellation' },
		{ hash: 'byo', label: 'Self-host' }
	];
</script>

<header class="sticky top-0 z-40 border-b border-border/60 bg-background/70 backdrop-blur-md">
	<nav class="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
		<a href={resolve('/')} class="flex items-center gap-2.5">
			<img src="/brand/winged-scroll-vault.webp" alt="" class="h-7 w-7" />
			<span class="lv-display text-lg font-semibold tracking-tight">{BRAND.name}</span>
		</a>
		<div class="hidden items-center gap-6 md:flex">
			{#each links as link (link.hash)}
				<a href="#{link.hash}" class="lv-kicker transition-opacity hover:opacity-70">{link.label}</a
				>
			{/each}
		</div>
		<a
			href={resolve('/login')}
			class="lv-lumen-ring rounded-full px-4 py-1.5 text-sm font-medium text-foreground transition-transform hover:-translate-y-px"
		>
			Open vault
		</a>
	</nav>
</header>
