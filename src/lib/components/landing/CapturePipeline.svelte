<script lang="ts">
	import { KICKERS, LANDING } from '#lib/brand/copy.js';

	// Pulse each step's lumen when it scrolls into view (product-true capture
	// lifecycle: bright cyan pulse settling to a steady amber glow).
	function pulseOnView(node: HTMLElement) {
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) {
						node.classList.add('lv-node-pulse');
						observer.disconnect();
					}
				}
			},
			{ threshold: 0.4 }
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}
</script>

<section id="pipeline" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
	<p class="lv-kicker">{KICKERS.pipeline}</p>
	<h2 class="lv-display mt-4 max-w-2xl text-3xl! font-semibold text-balance sm:text-4xl!">
		Every fragment you capture becomes something your agents can use.
	</h2>
	<div class="mt-12 grid gap-6 md:grid-cols-3">
		{#each LANDING.pipeline as step, i (step.title)}
			<article class="lv-glass-card p-6">
				<div class="flex items-center gap-3">
					<span use:pulseOnView class="lv-status-lumen text-primary" aria-hidden="true"></span>
					<h3 class="lv-display text-xl! font-semibold">{step.title}</h3>
				</div>
				<hr class="lv-vault-seam my-4" />
				<p class="text-sm leading-relaxed text-muted-foreground">{step.body}</p>
				{#if i === 0}
					<p class="lv-kicker mt-5">Sealed as a lumen</p>
				{:else if i === 1}
					<p class="lv-kicker mt-5">Linked in the constellation</p>
				{:else}
					<p class="lv-kicker mt-5">Hermes on watch</p>
				{/if}
			</article>
		{/each}
	</div>
</section>
