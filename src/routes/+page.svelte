<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ensureSessionBootstrapped } from '#lib/auth/session-init.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { BRAND } from '#lib/brand/copy.js';
	import LandingNav from '#lib/components/landing/LandingNav.svelte';
	import LandingHero from '#lib/components/landing/LandingHero.svelte';
	import CapturePipeline from '#lib/components/landing/CapturePipeline.svelte';
	import GatewayWall from '#lib/components/landing/GatewayWall.svelte';
	import BrainShowcase from '#lib/components/landing/BrainShowcase.svelte';
	import ByoSection from '#lib/components/landing/ByoSection.svelte';
	import LandingFooter from '#lib/components/landing/LandingFooter.svelte';

	// Signed-in users go straight to the app; ?stay=1 keeps the landing visible.
	onMount(async () => {
		await ensureSessionBootstrapped();
		if (session.isAuthenticated && !page.url.searchParams.has('stay')) {
			goto(resolve('home'));
		}
	});

	const description = `${BRAND.subline}`;
</script>

<svelte:head>
	<title>{BRAND.name} — {BRAND.motto}</title>
	<meta name="description" content={description} />
	<meta property="og:title" content="{BRAND.name} — {BRAND.motto}" />
	<meta property="og:description" content={description} />
	<meta property="og:type" content="website" />
	<!-- og:image, twitter:image, twitter:card: owned by +layout.svelte, which
	     emits the absolute, environment-correct versions for every route. -->
</svelte:head>

<div class="lv-aurora-bg lv-aurora-animated min-h-dvh text-foreground">
	<LandingNav />
	<main>
		<LandingHero />
		<CapturePipeline />
		<GatewayWall />
		<BrainShowcase />
		<ByoSection />
	</main>
	<LandingFooter />
</div>
