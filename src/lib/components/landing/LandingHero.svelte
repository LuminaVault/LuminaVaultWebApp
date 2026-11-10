<script lang="ts">
	import { resolve } from '$app/paths';
	import { BRAND, CTA, KICKERS } from '#lib/brand/copy.js';
	import AppLinks from './AppLinks.svelte';

	// The tagline is two sentences; each gets its own line, the second muted.
	const [taglineLead, ...taglineRest] = BRAND.tagline.split('. ');
	const lines = [taglineRest.length ? `${taglineLead}.` : taglineLead, taglineRest.join('. ')];
</script>

<section class="hero relative overflow-hidden">
	<div class="lv-starfield pointer-events-none absolute inset-0" aria-hidden="true"></div>
	<div class="glow pointer-events-none absolute" aria-hidden="true"></div>

	<div
		class="relative mx-auto flex max-w-4xl flex-col items-center px-4 pt-16 text-center sm:px-6 sm:pt-24"
	>
		<a href="#pipeline" class="pill group">
			<span class="dot" aria-hidden="true"></span>
			{KICKERS.hero.replace(' / ', ' ')}
			<span class="arrow" aria-hidden="true">→</span>
		</a>

		<h1 class="hero-title lv-display mt-8 font-semibold">
			<span class="block text-balance">{lines[0]}</span>
			{#if lines[1]}
				<span class="block text-balance text-muted-foreground">{lines[1]}</span>
			{/if}
		</h1>
		<p class="mt-6 max-w-xl text-base text-balance text-muted-foreground sm:text-lg">
			{BRAND.subline}
		</p>

		<div class="mt-9 flex flex-wrap items-center justify-center gap-4">
			<a
				href={resolve(CTA.primary.href)}
				class="lv-lumen-ring rounded-full px-6 py-3 text-sm font-semibold text-foreground transition-transform hover:-translate-y-0.5"
			>
				{CTA.primary.label}
			</a>
			<a href="#brain" class="lv-kicker py-3 transition-opacity hover:opacity-70">
				See the constellation
			</a>
		</div>

		<div class="mt-8">
			<AppLinks />
		</div>
	</div>

	<!-- Decorative, so it loads after first paint: a dynamic import keeps the
	     wall and its card data out of the landing node (see bundle-budget.e2e.ts).
	     The hero's bottom padding already reserves its space. -->
	{#await import('./HeroCardWall.svelte') then { default: HeroCardWall }}
		<HeroCardWall />
	{/await}
</section>

<style>
	/* Scoped so it outranks the unlayered `h1` size in layout.css. */
	.hero-title {
		font-size: clamp(2.25rem, 6vw, 3.75rem);
		line-height: 1.06;
		letter-spacing: -0.025em;
	}
	.hero {
		/* Shared with HeroCardWall: card height drives the wall and the padding
		   that keeps the copy clear of it. */
		--card-h: clamp(11rem, 26vh, 18rem);
		padding-bottom: calc(var(--card-h) * 1.25);
	}
	.glow {
		top: -10rem;
		left: 50%;
		width: 42rem;
		max-width: 100%;
		height: 24rem;
		translate: -50% 0;
		border-radius: 9999px;
		background: rgb(var(--lv-primary-rgb) / 0.1);
		filter: blur(64px);
	}
	.pill {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.375rem 1rem;
		border-radius: 9999px;
		border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
		background: color-mix(in srgb, var(--card) 60%, transparent);
		font-size: 0.875rem;
		color: var(--muted-foreground);
		transition: border-color var(--lv-motion-base) var(--lv-ease-lumen);
	}
	.pill:hover {
		border-color: rgb(var(--lv-primary-rgb) / 0.5);
	}
	.dot {
		width: 6px;
		height: 6px;
		border-radius: 9999px;
		background: var(--lv-accent);
	}
	.arrow {
		opacity: 0.5;
		transition: translate var(--lv-motion-base) var(--lv-ease-lumen);
	}
	.pill:hover .arrow {
		translate: 2px 0;
	}
	@media (prefers-reduced-motion: reduce) {
		.arrow {
			transition: none;
		}
	}
</style>
