<script lang="ts">
	import { APP_LINKS, type AppLink } from '#lib/brand/copy.js';

	/**
	 * Native app links under the hero CTA, as the official App Store and Google
	 * Play badges (`static/badges/`). Badge rules: never recolour, angle or
	 * animate the artwork, keep it at least 40px tall, and give both stores the
	 * same visual size.
	 *
	 * They stay secondary to "Create your vault". `lv-lumen-ring` is reserved for
	 * one element per view (see palette.css) and the hero spends it on signup —
	 * the web app is the thing a visitor can use right now.
	 *
	 * A link with no `href` renders as a muted badge with its pending label and is
	 * not an anchor, rather than pointing somewhere dead. A TestFlight `href`
	 * gets a "Beta · TestFlight" caption so the badge is honest about what it
	 * opens.
	 */
	// Injectable so both states can be rendered in a test without mocking the
	// copy module; the page never passes it.
	let { links = APP_LINKS }: { links?: AppLink[] } = $props();

	const isBeta = (href: string) => /testflight\.apple\.com/i.test(href);
</script>

<ul
	class="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:justify-center sm:gap-6"
	aria-label="Mobile apps"
>
	{#each links as link (link.platform)}
		<li class="flex flex-col items-center gap-1.5">
			{#if link.href}
				<!-- Absolute URL on another origin, so no resolve(); see eslint.config.js. -->
				<a
					href={link.href}
					target="_blank"
					rel="noopener noreferrer"
					class="badge rounded-lg transition-opacity hover:opacity-85"
				>
					{@render badge(link.platform, link.label)}
				</a>
				{#if isBeta(link.href)}
					<span class="text-xs text-muted-foreground">Beta · TestFlight</span>
				{/if}
			{:else}
				<span class="badge muted">{@render badge(link.platform, '')}</span>
				<span class="text-xs text-muted-foreground">{link.pendingLabel}</span>
			{/if}
		</li>
	{/each}
</ul>

{#snippet badge(platform: AppLink['platform'], alt: string)}
	{#if platform === 'ios'}
		<!-- Black badge on the light theme, white-outline badge on the dark ones.
		     The hidden one is display:none, so it drops out of the accessibility tree. -->
		<img
			src="/badges/download-on-the-app-store-white.svg"
			{alt}
			width="132"
			height="44"
			class="on-dark block h-11 w-auto"
		/>
		<img
			src="/badges/download-on-the-app-store.svg"
			{alt}
			width="132"
			height="44"
			class="on-light block h-11 w-auto"
		/>
	{:else}
		<!-- The Play PNG carries built-in padding (564×168 visible of 646×250);
		     crop it so its visible artwork is 44px tall, like Apple's. -->
		<span class="play-crop block"
			><img src="/badges/google-play-badge.png" {alt} width="169" height="66" /></span
		>
	{/if}
{/snippet}

<style>
	.badge {
		display: block;
	}
	.muted {
		opacity: 0.45;
		filter: grayscale(1);
	}
	.on-light {
		display: none;
	}
	:global(:root:not(.dark)) .on-light {
		display: block;
	}
	:global(:root:not(.dark)) .on-dark {
		display: none;
	}
	.play-crop {
		width: 147.7px;
		height: 44px;
		overflow: hidden;
	}
	.play-crop img {
		display: block;
		max-width: none;
		width: 169.2px;
		height: 65.5px;
		margin: -10.74px 0 0 -10.74px;
	}
</style>
