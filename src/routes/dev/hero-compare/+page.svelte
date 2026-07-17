<script lang="ts">
	import { dev } from '$app/environment';
	import HeroConstellationA from '$lib/components/landing/candidates/HeroConstellationA.svelte';
	import HeroConstellationB from '$lib/components/landing/candidates/HeroConstellationB.svelte';
	import HeroConstellationC from '$lib/components/landing/candidates/HeroConstellationC.svelte';

	const candidates = [
		{
			id: 'A',
			name: 'Fragments assemble',
			note: 'Capture glyphs settle into the live graph — closest to the product.',
			component: HeroConstellationA
		},
		{
			id: 'B',
			name: 'Vault aperture',
			note: 'Keyhole ring orbiting the winged-scroll seal — most brand-forward.',
			component: HeroConstellationB
		},
		{
			id: 'C',
			name: 'Gateway streams',
			note: 'Channels flowing into one brain — leads with the integrations story.',
			component: HeroConstellationC
		}
	];
</script>

{#if dev}
	<div class="lv-aurora-bg min-h-dvh px-6 py-12 text-foreground">
		<p class="lv-kicker">Hero candidates / Pick one</p>
		<h1 class="lv-display mt-3 text-3xl font-semibold">Landing hero compare</h1>
		<p class="mt-2 max-w-xl text-sm text-muted-foreground">
			Dev-only. The landing page keeps the static baseline until a winner is wired into
			LandingHero.svelte.
		</p>
		<div class="mt-10 grid gap-8 xl:grid-cols-3">
			{#each candidates as candidate (candidate.id)}
				<figure class="lv-glass-card p-4">
					<div class="lv-starfield rounded-lg">
						<candidate.component />
					</div>
					<figcaption class="mt-4">
						<p class="lv-kicker">Candidate {candidate.id}</p>
						<p class="lv-display mt-1 text-lg font-semibold">{candidate.name}</p>
						<p class="mt-1 text-sm text-muted-foreground">{candidate.note}</p>
					</figcaption>
				</figure>
			{/each}
		</div>
	</div>
{:else}
	<p class="p-8 text-sm text-muted-foreground">Not available.</p>
{/if}
