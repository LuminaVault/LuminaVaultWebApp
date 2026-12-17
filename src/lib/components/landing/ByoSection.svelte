<script lang="ts">
	import { resolve } from '$app/paths';
	import { KICKERS } from '#lib/brand/copy.js';

	const cards = [
		{
			title: 'Connect your agents',
			body: 'Give Claude Code, Codex, Muse or any MCP client a revocable token. They search and read your vault, and save what they learn back to it.',
			label: 'MCP',
			connect: true
		},
		{
			title: 'Bring your own keys',
			body: 'Anthropic, OpenAI, Gemini, xAI, OpenRouter and more — your keys route straight to the provider. Pick a primary model and a fallback.',
			label: 'BYO models'
		},
		{
			title: 'Teach it skills',
			body: 'Use the built-in skills or write your own, and run them on a schedule or when you ask.',
			label: 'Skills'
		}
	];
</script>

<section id="byo" class="scroll-mt-20 border-t border-border/60">
	<div class="mx-auto max-w-6xl px-4 py-20 sm:px-6">
		<p class="lv-kicker">{KICKERS.byo}</p>
		<h2 class="lv-display mt-4 max-w-2xl text-3xl! font-semibold text-balance sm:text-4xl!">
			Your vault, your models, your agents.
		</h2>
		<div class="mt-12 grid gap-6 md:grid-cols-3">
			{#each cards as card (card.title)}
				<article class="lv-sigil-frame bg-card/40 p-6">
					<p class="lv-kicker">{card.label}</p>
					<h3 class="lv-display mt-3 text-xl! font-semibold">{card.title}</h3>
					<p class="mt-3 text-sm leading-relaxed text-muted-foreground">{card.body}</p>
					{#if card.connect}
						<a
							href={resolve('/connect')}
							class="mt-4 inline-block text-sm font-medium underline underline-offset-4 hover:text-foreground"
							>How to connect your assistant</a
						>
					{/if}
				</article>
			{/each}
		</div>
	</div>
</section>
