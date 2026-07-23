<script lang="ts">
	let {
		eyebrow = 'Command Center',
		title = 'LuminaVault'
	}: {
		eyebrow?: string;
		title?: string;
	} = $props();
</script>

<div class="flex flex-col gap-0.5">
	<p class="text-muted-foreground text-[11px] font-bold tracking-[0.2em] uppercase">{eyebrow}</p>
	<span class="font-medium text-primary lv-display">{title}</span>
</div>
