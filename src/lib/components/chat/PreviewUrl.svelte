<script lang="ts">
	import { ExternalLink } from '@lucide/svelte';

	let { url }: { url: string } = $props();

	const host = $derived.by(() => {
		try {
			return new URL(url).hostname;
		} catch {
			return url;
		}
	});
</script>

<!--
	A link card, never an inline frame. Rendering someone else's page inside
	the app would run their scripts against our origin's neighbours, and most
	sites refuse to be framed anyway — so the honest thing is a card that says
	where it goes and lets the browser do the rest.
-->
<a
	href={url}
	target="_blank"
	rel="noopener noreferrer external"
	class="border-border/60 hover:bg-muted/40 flex items-start gap-2.5 rounded-xl border p-3"
>
	<ExternalLink class="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
	<span class="min-w-0 flex-1">
		<span class="block text-xs font-medium">{host}</span>
		<span class="text-muted-foreground block break-all text-[0.7rem]">{url}</span>
	</span>
</a>
