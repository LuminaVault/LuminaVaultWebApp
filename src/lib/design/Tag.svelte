<script lang="ts">
	import type { Snippet } from 'svelte';

	type Tone = 'muted' | 'accent' | 'warning' | 'danger' | 'success';

	let { tone = 'muted', children }: { tone?: Tone; children?: Snippet } = $props();
</script>

<span
	class="lv-ds-tag"
	class:lv-ds-tag-accent={tone === 'accent'}
	class:lv-ds-tag-warning={tone === 'warning'}
	class:lv-ds-tag-danger={tone === 'danger'}
	class:lv-ds-tag-success={tone === 'success'}
>
	{@render children?.()}
</span>
