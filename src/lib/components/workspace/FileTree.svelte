<script lang="ts">
	import type { WorkspaceViewModel } from '#lib/workspace/workspace-view-model.svelte.js';
	import { ChevronUp, File, Folder } from '@lucide/svelte';

	let { vm }: { vm: WorkspaceViewModel } = $props();
</script>

<nav class="flex min-h-0 flex-col" aria-label="Files">
	<div class="border-border/60 flex items-center gap-2 border-b px-3 py-2">
		<button
			type="button"
			class="text-muted-foreground hover:text-foreground disabled:opacity-40"
			aria-label="Go to parent directory"
			disabled={!vm.canGoUp}
			onclick={() => vm.goUp()}
		>
			<ChevronUp class="size-4" aria-hidden="true" />
		</button>
		<!-- The path is the only thing telling the reader where they are, so it
		     truncates from the left: the tail is the part that changes. -->
		<p class="min-w-0 flex-1 truncate text-left text-xs" title={vm.cwd}>
			{vm.cwd}
		</p>
	</div>

	<ul class="min-h-0 flex-1 overflow-y-auto py-1">
		{#each vm.entries as entry (entry.path)}
			<li>
				<button
					type="button"
					class="hover:bg-muted/50 flex w-full items-center gap-2 px-3 py-1 text-left text-xs"
					class:font-medium={entry.isDirectory}
					onclick={() => vm.openEntry(entry)}
				>
					{#if entry.isDirectory}
						<Folder class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
					{:else}
						<File class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
					{/if}
					<span class="truncate">{entry.name}</span>
				</button>
			</li>
		{/each}

		{#if vm.entries.length === 0 && !vm.loadingTree}
			<li class="text-muted-foreground px-3 py-2 text-xs">This folder is empty.</li>
		{/if}
	</ul>
</nav>
