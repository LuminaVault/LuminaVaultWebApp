<script lang="ts">
	import { resolve } from '$app/paths';
	import { CTA, KICKERS } from '#lib/brand/copy.js';
</script>

<section id="brain" class="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
	<div class="grid items-center gap-12 lg:grid-cols-2">
		<div class="lv-glass-card overflow-hidden p-2">
			<img
				src="/brand/get-started-hero.webp"
				alt="Lumina, the keeper of memories, reading a glowing scroll in the vault library"
				class="h-auto w-full rounded-lg"
				width="1280"
				height="720"
				loading="lazy"
				decoding="async"
			/>
		</div>
		<div>
			<p class="lv-kicker">{KICKERS.constellation}</p>
			<h2 class="lv-display mt-4 text-3xl! font-semibold text-balance sm:text-4xl!">
				Every lumen becomes a node you can fly through.
			</h2>
			<p class="mt-5 max-w-xl leading-relaxed text-muted-foreground">
				The constellation is your vault made visible: memories, notes, and links arranged by what
				they mean, not where you filed them. Open a node to read its source, follow an edge to see
				why two thoughts touch.
			</p>
			<p class="mt-4 max-w-xl leading-relaxed text-muted-foreground">
				On iPhone it renders in RealityKit; on the web it is a live 3D graph. Same brain, every
				screen.
			</p>
			<a
				href={resolve(CTA.constellation.href)}
				class="lv-kicker mt-8 inline-block transition-opacity hover:opacity-70"
			>
				{CTA.constellation.label}
			</a>
		</div>
	</div>
</section>
