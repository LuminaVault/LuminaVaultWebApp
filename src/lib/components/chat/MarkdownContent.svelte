<script lang="ts">
	import { marked } from 'marked';
	import { browser } from '$app/environment';
	import DOMPurify from 'dompurify';

	let { source, class: className = '' }: { source: string; class?: string } = $props();

	marked.setOptions({ gfm: true, breaks: true });

	// Assistant output / retrieved memory / tool output is UNTRUSTED — sanitize the
	// marked HTML before it reaches `{@html}` (stored-XSS boundary). DOMPurify needs a
	// DOM, so it only runs in the browser; SSR/Workers (no DOM, chat is client-rendered
	// behind an onMount auth guard) falls back to plain escaped text.
	function escapeHTML(s: string): string {
		return s
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	}

	// Force external links to open safely (no reverse-tabnabbing / referrer leak).
	if (browser) {
		DOMPurify.addHook('afterSanitizeAttributes', (node) => {
			if (node.tagName === 'A' && node.getAttribute('href')) {
				node.setAttribute('target', '_blank');
				node.setAttribute('rel', 'noopener noreferrer nofollow');
			}
		});
	}

	function render(md: string): string {
		if (!browser) return escapeHTML(md);
		const raw = marked.parse(md, { async: false }) as string;
		return DOMPurify.sanitize(raw, {
			USE_PROFILES: { html: true },
			FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed'],
			FORBID_ATTR: ['style']
		});
	}

	const html = $derived(render(source));
</script>

<div class="prose prose-invert prose-sm max-w-none {className}">
	{@html html}
</div>

<style>
	:global(.prose pre) {
		background: rgb(0 0 0 / 0.35);
		border-radius: 0.5rem;
		padding: 0.75rem 1rem;
	}
	:global(.prose code) {
		color: var(--lv-primary);
	}
</style>
