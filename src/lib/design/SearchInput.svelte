<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'class' | 'type'> & {
		value?: string;
		class?: string;
	};

	let {
		value = $bindable(''),
		placeholder = 'Search',
		class: className = '',
		...rest
	}: Props = $props();
</script>

<div class="lv-ds-search {className}">
	<span class="lv-ds-search-icon" aria-hidden="true">
		<svg width="14" height="14" viewBox="0 0 16 16" fill="none">
			<circle cx="7" cy="7" r="4.25" stroke="currentColor" stroke-width="1.5" />
			<path
				d="M10.5 10.5L13.5 13.5"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
			/>
		</svg>
	</span>
	<input
		class="lv-ds-input"
		type="search"
		{placeholder}
		bind:value
		aria-label={placeholder}
		{...rest}
	/>
	{#if value}
		<button
			type="button"
			class="lv-ds-btn lv-ds-btn-icon lv-ds-search-clear"
			aria-label="Clear search"
			onclick={() => (value = '')}
		>
			<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
				<path
					d="M3 3l6 6M9 3L3 9"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
				/>
			</svg>
		</button>
	{/if}
</div>
