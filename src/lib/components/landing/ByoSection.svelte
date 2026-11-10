<script lang="ts">
	import { KICKERS } from '#lib/brand/copy.js';

	const cards = [
		{
			title: 'Self-host Hermes',
			body: 'Point LuminaVault at your own Hermes server — a VPS, a homelab box, a Tailscale node. Remote stays the source of truth.',
			label: 'BYO server'
		},
		{
			title: 'Bring your own keys',
			body: 'Anthropic, OpenAI, Gemini, xAI, NVIDIA, Nous, OpenRouter, Ollama — your keys route straight to the provider. Pool them, whitelist them, swap them.',
			label: 'BYO models'
		},
		{
			title: 'Teach it skills',
			body: 'Install skills from the marketplace or write your own — recurring jobs, capture hooks, and agents that act on your vault.',
			label: 'Skills'
		}
	];
</script>

<section id="byo" class="scroll-mt-20 border-t border-border/60">
	<div class="mx-auto max-w-6xl px-4 py-20 sm:px-6">
		<p class="lv-kicker">{KICKERS.byo}</p>
		<h2 class="lv-display mt-4 max-w-2xl text-3xl! font-semibold text-balance sm:text-4xl!">
			Infrastructure you own, intelligence you choose.
		</h2>
		<div class="mt-12 grid gap-6 md:grid-cols-3">
			{#each cards as card (card.title)}
				<article class="lv-sigil-frame bg-card/40 p-6">
					<p class="lv-kicker">{card.label}</p>
					<h3 class="lv-display mt-3 text-xl! font-semibold">{card.title}</h3>
					<p class="mt-3 text-sm leading-relaxed text-muted-foreground">{card.body}</p>
				</article>
			{/each}
		</div>
	</div>
</section>
