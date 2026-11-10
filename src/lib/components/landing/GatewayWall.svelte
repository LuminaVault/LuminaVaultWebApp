<script lang="ts">
	import { KICKERS, LANDING } from '#lib/brand/copy.js';
</script>

<section id="gateways" class="lv-constellation scroll-mt-20 border-y border-border/60">
	<div class="mx-auto max-w-6xl px-4 py-20 sm:px-6">
		<p class="lv-kicker">{KICKERS.gateways}</p>
		<h2 class="lv-display mt-4 max-w-2xl text-3xl! font-semibold text-balance sm:text-4xl!">
			Your brain follows you into every conversation.
		</h2>
		<p class="mt-4 max-w-xl text-muted-foreground">
			Open a gateway and capture or recall from the chats you already live in — no new inbox, no
			copy-paste.
		</p>

		<div class="mt-12 grid items-center gap-10 lg:grid-cols-[1fr_auto_1fr]">
			<ul
				class="flex flex-wrap justify-center gap-3 lg:justify-end"
				aria-label="Messaging gateways"
			>
				{#each LANDING.gateways as gateway (gateway)}
					<li class="lv-sigil-frame flex items-center gap-2.5 px-4 py-2">
						<span class="lv-status-lumen scale-75 text-primary" aria-hidden="true"></span>
						<span class="text-sm font-medium">{gateway}</span>
					</li>
				{/each}
			</ul>
			<div class="justify-self-center">
				<img
					src="/brand/hermie-hero.webp"
					alt="Hermie, the LuminaVault messenger"
					class="h-36 w-36 object-contain drop-shadow-[0_0_24px_rgb(0_212_255/0.25)]"
					width="687"
					height="1024"
					loading="lazy"
					decoding="async"
				/>
			</div>
			<ul class="flex flex-wrap justify-center gap-3 lg:justify-start" aria-label="Model providers">
				{#each LANDING.providers as provider (provider)}
					<li class="lv-sigil-frame px-4 py-2">
						<span class="lv-kicker">{provider}</span>
					</li>
				{/each}
			</ul>
		</div>
		<p class="lv-kicker mt-10 hidden text-center lg:block">
			Gateways on the left / Your keys on the right
		</p>
	</div>
</section>
