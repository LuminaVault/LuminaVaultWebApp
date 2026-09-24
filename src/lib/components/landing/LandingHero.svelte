<script lang="ts">
	import { resolve } from '$app/paths';
	import { BRAND, CTA, KICKERS } from '#lib/brand/copy.js';
	import AppLinks from './AppLinks.svelte';

	// Hero graphic: baseline static render until a constellation candidate is
	// picked. Compare the three candidates at /dev/hero-compare (dev only),
	// then swap the winner in here.
</script>

<section class="relative overflow-hidden">
	<div class="lv-starfield pointer-events-none absolute inset-0" aria-hidden="true"></div>
	<div
		class="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-20 pb-24 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-28"
	>
		<div>
			<p class="lv-kicker">{KICKERS.hero}</p>
			<h1
				class="lv-display mt-5 text-4xl leading-[1.08] font-semibold text-balance sm:text-5xl lg:text-6xl"
			>
				{BRAND.tagline}
			</h1>
			<p class="mt-6 max-w-xl text-lg text-muted-foreground">{BRAND.subline}</p>
			<div class="mt-9 flex flex-wrap items-center gap-4">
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
			<AppLinks />
		</div>
		<div class="lv-glass-card lv-constellation relative p-6">
			<img
				src="/brand/splash-hero.webp"
				alt="LuminaVault — a luminous vault of connected memories"
				class="h-auto w-full rounded-lg"
				width="832"
				height="1248"
				fetchpriority="high"
				decoding="async"
			/>
		</div>
	</div>
</section>
