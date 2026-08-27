<script lang="ts">
	// The one page title in the app. Pages used to render their own `<h1>` on
	// top of this, so every route announced itself twice — Home printed
	// "Command Center" in both. Compact by design: it is chrome, and the page
	// below it is the content.
	let {
		eyebrow = 'LuminaVault',
		title = 'LuminaVault'
	}: {
		eyebrow?: string;
		title?: string;
	} = $props();
</script>

<div class="flex min-w-0 flex-col gap-0.5">
	<p class="text-muted-foreground text-[11px] font-bold tracking-[0.2em] uppercase">{eyebrow}</p>
	<h1 class="lv-display text-primary truncate text-base font-medium">{title}</h1>
</div>
