<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'class'> & {
		label?: string;
		value?: string;
		class?: string;
	};

	let {
		label,
		value = $bindable(''),
		placeholder = '',
		id,
		class: className = '',
		...rest
	}: Props = $props();

	const autoId = $props.id();
	const fieldId = $derived(id ?? autoId);
</script>

<label class="lv-ds-field {className}">
	{#if label}
		<span class="lv-ds-field-label" id="{fieldId}-label">{label}</span>
	{/if}
	<input
		class="lv-ds-input"
		{placeholder}
		bind:value
		id={fieldId}
		aria-labelledby={label ? `${fieldId}-label` : undefined}
		{...rest}
	/>
</label>
