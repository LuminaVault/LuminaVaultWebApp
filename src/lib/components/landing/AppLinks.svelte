<script lang="ts">
	import { APP_LINKS, type AppLink } from '#lib/brand/copy.js';
	import { Apple, Smartphone } from '@lucide/svelte';

	/**
	 * Native app links under the hero CTA.
	 *
	 * Deliberately *not* the official App Store / Google Play badges. Those have
	 * mandatory artwork and only make sense once a real listing exists — neither
	 * does yet, and no badge art is committed to this repo. Until then these are
	 * plain buttons that say what they actually do.
	 *
	 * They are also deliberately secondary. `lv-lumen-ring` is reserved for one
	 * element per view (see palette.css) and the hero already spends it on
	 * "Create your vault" — the web app is the thing a visitor can use right now,
	 * so it stays the loudest thing on the page.
	 *
	 * A link with no `href` renders muted and non-interactive rather than
	 * pointing somewhere dead.
	 */
	// Injectable so both states can be rendered in a test without mocking the
	// copy module; the page never passes it.
	let { links = APP_LINKS }: { links?: AppLink[] } = $props();

	const icons = { ios: Apple, android: Smartphone };
</script>

<ul class="mt-6 flex flex-wrap items-center gap-3" aria-label="Mobile apps">
	{#each links as link (link.platform)}
		{@const Icon = icons[link.platform]}
		<li>
			{#if link.href}
				<!-- Absolute URL on another origin, so no resolve(); see eslint.config.js. -->
				<a
					href={link.href}
					target="_blank"
					rel="noopener noreferrer"
					class="border-border/80 bg-card/50 hover:border-border hover:bg-card/80 inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-medium transition-colors"
				>
					<Icon class="size-4" aria-hidden="true" />
					{link.label}
				</a>
			{:else}
				<span
					class="border-border/50 text-muted-foreground inline-flex cursor-default items-center gap-2 rounded-full border border-dashed px-5 py-2.5 text-sm"
				>
					<Icon class="size-4 opacity-60" aria-hidden="true" />
					{link.pendingLabel}
				</span>
			{/if}
		</li>
	{/each}
</ul>
