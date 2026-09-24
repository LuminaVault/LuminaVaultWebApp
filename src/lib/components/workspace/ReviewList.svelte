<script lang="ts">
	import type { WorkspaceViewModel } from '#lib/workspace/workspace-view-model.svelte.js';
	import { churn } from '#lib/workspace/workspace.js';

	let { vm }: { vm: WorkspaceViewModel } = $props();

	const totals = $derived(churn(vm.changes));

	// Status comes from upstream as a free string so an unfamiliar state shows
	// as itself. Only the common ones get a short letter; anything else keeps
	// its own word rather than being forced into a bucket it does not fit.
	function badge(status: string): string {
		switch (status) {
			case 'added':
				return 'A';
			case 'deleted':
				return 'D';
			case 'renamed':
				return 'R';
			case 'untracked':
				return 'U';
			case 'modified':
				return 'M';
			default:
				return status;
		}
	}
</script>

<section class="flex min-h-0 flex-col" aria-label="Changed files">
	<div class="border-border/60 flex items-baseline gap-2 border-b px-3 py-2">
		<h2 class="text-muted-foreground text-[0.65rem] font-semibold tracking-[0.18em] uppercase">
			Changes
		</h2>
		{#if vm.changes.length > 0}
			<p class="text-muted-foreground flex-1 text-right text-[0.7rem] tabular-nums">
				<span class="text-emerald-500">+{totals.added}</span>
				<span class="text-destructive">−{totals.removed}</span>
			</p>
		{/if}
	</div>

	{#if vm.changes.length === 0}
		<p class="text-muted-foreground px-3 py-3 text-xs">Nothing has changed in this checkout.</p>
	{:else}
		<ul class="min-h-0 flex-1 overflow-y-auto py-1">
			{#each vm.changes as change (change.path)}
				<li>
					<button
						type="button"
						class="hover:bg-muted/50 flex w-full items-center gap-2 px-3 py-1 text-left text-xs"
						class:bg-muted={vm.selection.kind === 'diff' && vm.selection.path === change.path}
						onclick={() => vm.showDiff(change.path)}
					>
						<span
							class="text-muted-foreground w-4 shrink-0 text-center font-mono text-[0.65rem]"
							title={change.status}
						>
							{badge(change.status)}
						</span>
						<span class="min-w-0 flex-1 truncate">{change.path}</span>
						<span class="shrink-0 text-[0.65rem] tabular-nums">
							<span class="text-emerald-500">+{change.added}</span>
							<span class="text-destructive">−{change.removed}</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</section>
