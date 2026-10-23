<script lang="ts">
	import { resolve } from '$app/paths';
	import { BRAND, CTA, KICKERS, LEGAL_LINKS, SOCIAL } from '#lib/brand/copy.js';
	import { telemetry } from '#lib/telemetry/posthog.js';

	const year = new Date().getFullYear();
</script>

<section class="relative overflow-hidden text-center">
	<div class="lv-starfield pointer-events-none absolute inset-0" aria-hidden="true"></div>
	<div class="relative mx-auto max-w-3xl px-4 py-24 sm:px-6">
		<p class="lv-kicker">{KICKERS.cta}</p>
		<h2 class="lv-display mt-5 text-3xl font-semibold text-balance sm:text-5xl">
			Start sealing lumens tonight.
		</h2>
		<p class="mt-5 text-muted-foreground">
			Free to start. Your vault, your keys, your infra — from the first capture.
		</p>
		<a
			href={resolve(CTA.primary.href)}
			class="lv-lumen-ring mt-9 inline-block rounded-full px-8 py-3.5 text-sm font-semibold text-foreground transition-transform hover:-translate-y-0.5"
		>
			{CTA.primary.label}
		</a>
	</div>
</section>

<footer class="pb-10">
	<hr class="lv-vault-seam mx-auto max-w-6xl" />
	<div
		class="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 pt-8 sm:flex-row sm:px-6"
	>
		<div class="flex items-center gap-2.5">
			<img
				src="/brand/winged-scroll-vault.webp"
				alt=""
				class="h-5 w-5 object-contain"
				width="687"
				height="1024"
				loading="lazy"
				decoding="async"
			/>
			<span class="text-sm text-muted-foreground">{BRAND.name} — {BRAND.motto}</span>
		</div>
		<nav class="flex items-center gap-6" aria-label="Legal and account">
			{#each LEGAL_LINKS as link (link.href)}
				<a
					href={resolve(link.href)}
					class="text-sm text-muted-foreground transition-colors hover:text-foreground"
				>
					{link.label}
				</a>
			{/each}
			<a
				href={resolve(CTA.signIn.href)}
				class="text-sm text-muted-foreground transition-colors hover:text-foreground"
			>
				{CTA.signIn.label}
			</a>
			<!-- Absolute URL on another origin, so no resolve(). -->
			<a
				href={SOCIAL.discord}
				target="_blank"
				rel="noopener noreferrer"
				onclick={() => telemetry.capture('discord_link_clicked', { surface: 'footer' })}
				class="text-sm text-muted-foreground transition-colors hover:text-foreground"
			>
				Join us on Discord
			</a>
			<span class="text-sm text-muted-foreground">© {year}</span>
		</nav>
	</div>
</footer>
