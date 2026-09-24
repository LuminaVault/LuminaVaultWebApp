<script lang="ts">
	import { renderChatMarkdown } from '#lib/chat/markdown.js';

	let {
		source,
		finalized = true,
		class: className = ''
	}: { source: string; finalized?: boolean; class?: string } = $props();

	const html = $derived(renderChatMarkdown(source, { finalized }));
</script>

<div class="prose prose-sm dark:prose-invert max-w-none {className}">
	<!--
		`renderChatMarkdown` runs every string through `sanitize-html` with an
		explicit tag allowlist, an attribute allowlist that permits only `href`,
		`title`, `class` and `align`, a scheme allowlist of http/https/mailto/tel,
		and `allowProtocolRelative: false`. Rendering markdown is the whole point
		of this component, so the sanitiser — not this directive — is where the
		safety argument lives. See `src/lib/chat/markdown.ts`.
	-->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html html}
</div>

<style>
	/* The code plate rides theme tokens so markdown stays readable in both
	   themes — this surface renders in chat, brain, today and vault. */
	:global(.prose pre) {
		background: var(--lv-code-plate);
		border: 1px solid var(--lv-code-plate-stroke);
		border-radius: 0.5rem;
		padding: 0.75rem 1rem;
		/* Tailwind Typography sets `--tw-prose-pre-code` to a light grey because
		   it assumes a permanently dark code plate. Ours follows the theme, so
		   the text has to as well: in light mode the default left fenced code at
		   about 1.07:1 against the plate, which is invisible. */
		color: var(--foreground);
	}
	:global(.prose code) {
		color: var(--lv-primary);
	}
	/* Inside a plate the text already sits on a tinted ground; keep it at body
	   colour so long code blocks don't read as one long accent run. */
	:global(.prose pre code) {
		color: inherit;
	}
</style>
