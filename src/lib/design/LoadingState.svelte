<script lang="ts">
	let {
		variant = 'placeholder',
		label = 'Loading'
	}: { variant?: 'placeholder' | 'inline'; label?: string } = $props();
</script>

{#if variant === 'inline'}
	<p class="lv-ds-loading-inline" role="status">
		<span class="lv-ds-spinner" aria-hidden="true"></span>
		{label}
	</p>
{:else}
	<div role="status" aria-label={label} style="display: grid; gap: 8px">
		<div class="lv-ds-placeholder" style="width: 46%"></div>
		<div class="lv-ds-placeholder" style="width: 100%"></div>
		<div class="lv-ds-placeholder" style="width: 72%"></div>
	</div>
{/if}
