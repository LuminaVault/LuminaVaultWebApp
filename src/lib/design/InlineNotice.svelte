<script lang="ts">
	import type { Snippet } from 'svelte';

	type Tone = 'warning' | 'danger' | 'info' | 'success';

	let { tone = 'warning', children }: { tone?: Tone; children?: Snippet } = $props();
</script>

<div class="lv-ds-notice lv-ds-notice-{tone}" role={tone === 'danger' ? 'alert' : 'status'}>
	<div>{@render children?.()}</div>
</div>
