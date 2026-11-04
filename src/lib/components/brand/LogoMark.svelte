<script lang="ts">
	/**
	 * The winged L. Decorative wherever it sits beside the wordmark, so `alt` is
	 * empty by default. Two images because the gold is darkened for light mode;
	 * `.dark` on <html> (mode-watcher) picks one.
	 */
	let {
		class: className = 'size-10',
		alt = '',
		eager = false
	}: { class?: string; alt?: string; eager?: boolean } = $props();
</script>

<img
	src="/brand/mark.webp"
	{alt}
	class="hidden object-contain dark:block {className}"
	width="366"
	height="361"
	loading={eager ? 'eager' : 'lazy'}
	decoding="async"
/>
<img
	src="/brand/mark-light.webp"
	{alt}
	class="block object-contain dark:hidden {className}"
	width="366"
	height="361"
	loading={eager ? 'eager' : 'lazy'}
	decoding="async"
/>
