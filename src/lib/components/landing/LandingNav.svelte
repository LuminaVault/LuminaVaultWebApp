<script lang="ts">
	import { resolve } from '$app/paths';
	import { BRAND, CTA, SOCIAL } from '#lib/brand/copy.js';

	// The section anchors only exist on the landing page. Legal pages render
	// this same nav and pass `false`, which also keeps the prerenderer from
	// flagging `/privacy#pipeline` as a link to a missing id.
	let { showSections = true }: { showSections?: boolean } = $props();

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
			<img
				src="/brand/winged-scroll-vault.webp"
				alt=""
				class="h-7 w-7 object-contain"
				width="687"
				height="1024"
				decoding="async"
			/>
			<span class="lv-display text-lg font-semibold tracking-tight">{BRAND.name}</span>
		</a>
		{#if showSections}
			<div class="hidden items-center gap-6 md:flex">
				{#each links as link (link.hash)}
					<a href="#{link.hash}" class="lv-kicker transition-opacity hover:opacity-70"
						>{link.label}</a
					>
				{/each}
			</div>
		{/if}
		<div class="flex items-center gap-4">
			<!-- Absolute URL on another origin, so no resolve(). -->
			<a
				href={SOCIAL.x}
				target="_blank"
				rel="noopener noreferrer"
				aria-label="Follow on X"
				class="text-sm text-muted-foreground transition-colors hover:text-foreground">X</a
			>
			<a
				href={resolve(CTA.signIn.href)}
				class="hidden text-sm text-muted-foreground transition-colors hover:text-foreground sm:inline"
			>
				{CTA.signIn.label}
			</a>
			<a
				href={resolve(CTA.primary.href)}
				class="lv-lumen-ring rounded-full px-4 py-1.5 text-sm font-medium text-foreground transition-transform hover:-translate-y-px"
			>
				{CTA.primary.label}
			</a>
		</div>
	</nav>
</header>
