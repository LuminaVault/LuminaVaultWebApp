<script lang="ts">
	import { resolve } from '$app/paths';
	import type { QueryHitDTO } from '$lib/chat/types';

	let { source }: { source: QueryHitDTO } = $props();

	const citation = $derived(source.citation);

	/** Filename only — the full path lives in the tooltip and the link. */
	const fileName = $derived.by(() => {
		const path = citation?.path;
		if (!path) return null;
		return path.split('/').pop() ?? path;
	});

	/** `Routing › Fallbacks` — where in the document the text came from. */
	const headingTrail = $derived((citation?.headingPath ?? []).join(' › '));

	const lineRange = $derived.by(() => {
		if (!citation) return null;
		const { startLine, endLine } = citation;
		return startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`;
	});

	/**
	 * Deep link into the vault viewer at the cited line. Only offered when the
	 * hit actually came from a file — a memory captured through chat has a line
	 * range within its own text, which there is nothing to open.
	 */
	const href = $derived.by(() => {
		if (!citation?.path) return null;
		const params = new URLSearchParams({
			path: citation.path,
			line: String(citation.startLine)
		});
		return `${resolve('/vault')}?${params}`;
	});

	/** Everything, for hover: the full trail then the matched text. */
	const tooltip = $derived.by(() => {
		const parts: string[] = [];
		if (citation?.path) parts.push(citation.path);
		if (headingTrail) parts.push(headingTrail);
		if (lineRange) parts.push(lineRange);
		const trail = parts.join(' › ');
		const body = source.snippet ?? source.content;
		return trail ? `${trail}\n\n${body}` : body;
	});

	const label = $derived.by(() => {
		if (!fileName) {
			// No citation: fall back to the old behaviour, a slice of the text.
			const text = source.content;
			return text.length > 48 ? `${text.slice(0, 48)}…` : text;
		}
		return headingTrail ? `${fileName} › ${headingTrail}` : fileName;
	});
</script>

{#snippet body()}
	<span class="max-w-[22rem] truncate">{label}</span>
	{#if lineRange}
		<span class="text-primary/70 shrink-0 font-mono text-[0.65rem]">{lineRange}</span>
	{/if}
{/snippet}

{#if href}
	<!--
		`svelte/no-navigation-without-resolve` flags this: the path IS resolved
		(see `href` above), but the rule cannot see through the query string
		appended to it, and its disable directive is not honoured in markup.
		Every internal link in this codebase currently trips the same rule.
		Kept as an anchor rather than a `goto` handler so middle-click and
		open-in-new-tab still work.
	-->
	<a
		{href}
		title={tooltip}
		class="border-primary/30 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/20 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs transition-colors"
	>
		{@render body()}
	</a>
{:else}
	<span
		title={tooltip}
		class="border-primary/30 bg-primary/10 text-primary inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs"
	>
		{@render body()}
	</span>
{/if}
