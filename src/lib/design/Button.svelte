<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Variant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'icon';

	type Props = Omit<HTMLButtonAttributes, 'class'> & {
		variant?: Variant;
		class?: string;
		children?: Snippet;
	};

	let {
		variant = 'primary',
		class: className = '',
		type = 'button',
		disabled = false,
		children,
		...rest
	}: Props = $props();
</script>

<button class="lv-ds-btn lv-ds-btn-{variant} {className}" {type} {disabled} {...rest}>
	{@render children?.()}
</button>
