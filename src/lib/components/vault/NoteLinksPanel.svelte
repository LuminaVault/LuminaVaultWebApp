<script lang="ts">
	import type { NoteLinkGroups, NoteLinkRow } from '#lib/vault/note-links.js';

	let {
		groups,
		loading = false,
		error = null,
		onOpen
	}: {
		groups: NoteLinkGroups | null;
		loading?: boolean;
		error?: string | null;
		onOpen: (path: string) => void;
	} = $props();

	const isEmpty = $derived(
		groups !== null &&
			groups.linkedFrom.length === 0 &&
			groups.linksTo.length === 0 &&
			groups.unresolved.length === 0
	);
	function displayLabel(label: string, path?: string | null): string {
		if (!path) return label.replace(/\.(md|markdown)$/i, '');
		const base = path.split('/').pop() ?? label;
		return base.replace(/\.(md|markdown)$/i, '').replace(/[-_]+/g, ' ').trim() || label;
	}
</script>

{#snippet list(title: string, rows: NoteLinkRow[], emptyText: string)}
	<section class="flex min-w-0 flex-col gap-1.5" aria-label={title}>
		<h3 class="text-muted-foreground text-xs font-medium">
			{title}
			<span class="text-muted-foreground/70">· {rows.length}</span>
		</h3>
		{#if rows.length === 0}
			<p class="text-muted-foreground/70 text-xs">{emptyText}</p>
		{:else}
			<ul class="flex flex-col gap-0.5">
				{#each rows as row (row.label)}
					<li>
						{#if row.path}
							{@const path = row.path}
							<button
								type="button"
								class="hover:bg-muted/40 text-primary w-full truncate rounded px-1.5 py-1 text-left text-sm transition-colors"
								onclick={() => onOpen(path)}
							>
								{displayLabel(row.label, row.path)}{#if row.count > 1}<span
										class="text-muted-foreground ml-1 text-xs">×{row.count}</span
									>{/if}
							</button>
						{:else}
							<span
								class="text-muted-foreground block truncate px-1.5 py-1 text-sm"
								title="No note with this name yet">[[{row.label}]]</span
							>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/snippet}

<div class="border-border/70 border-t px-4 py-3" data-testid="note-links">
	{#if loading && groups === null}
		<p class="text-muted-foreground text-xs">Loading links…</p>
	{:else if error}
		<p class="text-muted-foreground text-xs">{error}</p>
	{:else if groups}
		{#if isEmpty}
			<p class="text-muted-foreground text-xs">No backlinks yet.</p>
		{:else}
			<div class="grid gap-4 sm:grid-cols-2">
				{@render list('Linked from', groups.linkedFrom, 'No notes link here yet.')}
				<div class="flex min-w-0 flex-col gap-3">
					{@render list('Links to', groups.linksTo, 'This note links to no other notes.')}
					{#if groups.unresolved.length > 0}
						{@render list('Not written yet', groups.unresolved, '')}
					{/if}
				</div>
			</div>
		{/if}
	{/if}
</div>
