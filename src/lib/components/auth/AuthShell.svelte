<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<div
	class="lv-aurora-bg lv-aurora-animated relative flex min-h-dvh flex-col items-center justify-center p-4"
>
	<div class="lv-starfield pointer-events-none absolute inset-0" aria-hidden="true"></div>
	<div class="mb-6 flex flex-col items-center gap-3 text-center">
		<img
			src="/brand/winged-scroll-vault.webp"
			alt=""
			class="size-16 object-contain drop-shadow-lg"
			width="687"
			height="1024"
			loading="lazy"
			decoding="async"
		/>
		<div>
			<h1 class="text-2xl font-semibold tracking-[-0.02em] text-primary lv-display">LuminaVault</h1>
			<p class="text-muted-foreground text-sm">Infra brain for AI agents.</p>
		</div>
	</div>

	<div
		class="border-border bg-card/80 lv-vault-surface w-full max-w-md rounded-xl border p-6 shadow-xl backdrop-blur-sm"
	>
		{@render children()}
	</div>
</div>
