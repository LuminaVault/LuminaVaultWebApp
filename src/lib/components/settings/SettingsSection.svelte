<script lang="ts">
	let {
		title,
		description,
		eyebrow,
		children
	}: {
		title: string;
		description?: string;
		/** Kicker line above the title, e.g. "Vault / Connections". */
		eyebrow?: string;
		children?: import('svelte').Snippet;
	} = $props();
</script>

<section class="border-border/80 bg-card/50 flex flex-col gap-4 rounded-2xl border p-5">
	<header>
		{#if eyebrow}
			<p class="lv-kicker mb-2">{eyebrow}</p>
		{/if}
		<h2 class="text-base font-semibold">{title}</h2>
		{#if description}
			<p class="text-muted-foreground mt-1 text-sm">{description}</p>
		{/if}
	</header>
	{#if children}
		<hr class="lv-vault-seam -mt-1" />
		{@render children()}
	{/if}
</section>
