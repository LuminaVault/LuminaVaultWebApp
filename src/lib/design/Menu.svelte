<script lang="ts">
	import type { Snippet } from 'svelte';
	import { trapFocus } from './focus-trap.js';

	type Item = {
		label: string;
		danger?: boolean;
		onSelect: () => void;
	};

	let {
		open = $bindable(false),
		label,
		items,
		trigger
	}: {
		open?: boolean;
		label: string;
		items: Item[];
		trigger?: Snippet;
	} = $props();

	let active = $state(0);

	function onKey(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			active = (active + 1) % items.length;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			active = (active - 1 + items.length) % items.length;
		} else if (event.key === 'Home') {
			event.preventDefault();
			active = 0;
		} else if (event.key === 'End') {
			event.preventDefault();
			active = items.length - 1;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			items[active]?.onSelect();
			open = false;
		}
	}
</script>

<div class="lv-ds-pop-host">
	{@render trigger?.()}
	{#if open}
		<div
			class="lv-ds-menu"
			role="menu"
			tabindex="-1"
			aria-label={label}
			use:trapFocus={{ onEscape: () => (open = false) }}
			onkeydown={onKey}
		>
			{#each items as item, index (item.label)}
				<button
					type="button"
					class="lv-ds-menu-item"
					class:lv-ds-menu-item-danger={item.danger}
					role="menuitem"
					data-active={index === active}
					data-autofocus={index === active ? '' : undefined}
					onclick={() => {
						item.onSelect();
						open = false;
					}}
				>
					{item.label}
				</button>
			{/each}
		</div>
	{/if}
</div>
