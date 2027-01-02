<script lang="ts">
	// The one page title in the app. Pages used to render their own `<h1>` on
	// top of this, so every route announced itself twice — Home printed
	// "Command Center" in both. Compact by design: it is chrome, and the page
	// below it is the content. The nav group is not repeated here; the sidebar
	// already shows it.
	let { title = 'LuminaVault' }: { title?: string } = $props();
</script>

<h1 class="text-foreground min-w-0 truncate text-[15px] font-semibold tracking-[-0.015em]">{title}</h1>
