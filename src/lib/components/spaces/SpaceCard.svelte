<script lang="ts">
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import { parseSpaceColor, resolveSpaceIcon } from '#lib/spaces/icons.js';
	import type { SpaceDTO } from '#lib/spaces/spaces-view-model.svelte.js';

	let {
		space,
		href,
		onEdit,
		onDelete
	}: {
		space: SpaceDTO;
		href?: string;
		onEdit?: () => void;
		onDelete?: () => void;
	} = $props();

	const Icon = $derived(resolveSpaceIcon(space.icon));
	const accent = $derived(parseSpaceColor(space.color) ?? 'var(--lv-primary)');
	const noteLabel = $derived(`${space.noteCount} ${space.noteCount === 1 ? 'note' : 'notes'}`);
</script>

<svelte:element
	this={href ? 'a' : 'div'}
	{href}
	class="border-border/80 bg-card/70 group hover:border-primary/40 hover:lv-glow-cyan relative flex h-full flex-col gap-3 rounded-2xl border p-5 backdrop-blur-sm transition-all hover:-translate-y-[1px]"
	style={`border-left: 3px solid ${accent}`}
>
	<div class="flex items-start justify-between gap-2">
		<div
			class="grid size-11 place-items-center rounded-xl"
			style={`background: color-mix(in srgb, ${accent} 18%, transparent)`}
		>
			<Icon class="size-5" style={`color: ${accent}`} />
		</div>
		{#if onEdit || onDelete}
			<div class="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
				{#if onEdit}
					<button
						type="button"
						class="text-muted-foreground hover:text-primary rounded-md px-2 py-1 text-xs"
						onclick={(e) => {
							e.preventDefault();
							onEdit();
						}}
					>
						Edit
					</button>
				{/if}
				{#if onDelete}
					<button
						type="button"
						class="text-muted-foreground hover:text-destructive rounded-md px-2 py-1 text-xs"
						onclick={(e) => {
							e.preventDefault();
							onDelete();
						}}
					>
						Delete
					</button>
				{/if}
			</div>
		{/if}
	</div>

	<div class="min-w-0 flex-1">
		<h3 class="truncate text-lg font-semibold">{space.name}</h3>
		<p class="text-primary mt-1 text-sm font-medium">{noteLabel}</p>
		{#if space.lastCompiledAt}
			<p class="text-muted-foreground mt-2 text-xs">
				Compiled {formatRelativeTime(space.lastCompiledAt)}
			</p>
		{/if}
		{#if space.category}
			<p class="text-muted-foreground mt-1 text-xs capitalize">{space.category}</p>
		{/if}
	</div>
</svelte:element>
