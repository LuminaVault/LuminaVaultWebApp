<script lang="ts">
	let { diff, truncated = false }: { diff: string; truncated?: boolean } = $props();

	// Coloured by line prefix rather than parsed into hunks. The server sends a
	// patch as text on purpose: parsing would mean inventing a hunk model every
	// consumer has to agree with, and this is what a reader actually needs.
	const lines = $derived(diff.split('\n'));

	function toneFor(line: string): string {
		if (line.startsWith('+++') || line.startsWith('---')) return 'text-muted-foreground';
		if (line.startsWith('@@')) return 'text-primary';
		if (line.startsWith('+')) return 'text-emerald-500';
		if (line.startsWith('-')) return 'text-destructive';
		return '';
	}
</script>

<div class="min-h-0 overflow-auto">
	{#if truncated}
		<!-- Saying so beats presenting a cut-short patch as the whole change. -->
		<p class="border-border/60 text-muted-foreground border-b px-3 py-1.5 text-[0.7rem]">
			This diff was too large to show in full.
		</p>
	{/if}
	<pre class="px-3 py-2 font-mono text-[0.7rem] leading-snug"><code
			>{#each lines as line, index (index)}<span class={toneFor(line)}
					>{line}
</span>{/each}</code
		></pre>
</div>
