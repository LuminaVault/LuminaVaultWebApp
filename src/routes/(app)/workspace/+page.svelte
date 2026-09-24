<script lang="ts">
	import { onMount } from 'svelte';
	import { session } from '#lib/stores/session.svelte.js';
	import { WorkspaceViewModel } from '#lib/workspace/workspace-view-model.svelte.js';
	import FileTree from '#lib/components/workspace/FileTree.svelte';
	import ReviewList from '#lib/components/workspace/ReviewList.svelte';
	import DiffView from '#lib/components/workspace/DiffView.svelte';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { GitBranch } from '@lucide/svelte';

	const vm = new WorkspaceViewModel(session.api);

	// The repository to inspect. Asked for rather than guessed: the server
	// refuses a missing path on purpose, because defaulting to the agent's
	// working directory would make a typo silently show a different tree.
	let root = $state('');

	onMount(() => {
		try {
			const remembered = localStorage.getItem('lv.workspace.root');
			if (remembered) {
				root = remembered;
				void vm.open(remembered);
			}
		} catch {
			/* private windows throw rather than returning null */
		}
	});

	function openRoot(event: SubmitEvent) {
		event.preventDefault();
		const trimmed = root.trim();
		if (!trimmed) return;
		try {
			localStorage.setItem('lv.workspace.root', trimmed);
		} catch {
			/* per-viewer convenience only */
		}
		void vm.open(trimmed);
	}
</script>

<!-- PageHeader sets the shell's title rather than rendering its own h1, so
     this must match the navigation label or the two disagree about where the
     reader is. `navigation.e2e.ts` asserts exactly that. -->
<PageHeader
	title="Code"
	description="What your agent is working on, read-only. Nothing here can stage, commit or push."
/>

<form class="mb-4 flex gap-2" onsubmit={openRoot}>
	<input
		class="border-input bg-background/60 min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-sm"
		placeholder="/absolute/path/to/repo"
		bind:value={root}
		aria-label="Repository path"
	/>
	<button
		type="submit"
		class="bg-primary text-primary-foreground rounded-lg px-3 py-1.5 text-sm disabled:opacity-50"
		disabled={root.trim().length === 0}
	>
		Open
	</button>
</form>

{#if vm.unsupported}
	<!-- A configuration state, not a fault: nothing is broken, there is simply
	     no checkout to look at. -->
	<StatePanel
		empty
		emptyTitle="No workspace to show"
		emptyDescription="This account has no remote Hermes, so there is no checkout for Lumina to read."
	/>
{:else if vm.error}
	<StatePanel error={vm.error} onRetry={() => vm.open(vm.root)} />
{:else if vm.root}
	{#if vm.status}
		<div class="text-muted-foreground mb-3 flex items-center gap-2 text-xs">
			<GitBranch class="size-3.5" aria-hidden="true" />
			<span>{vm.status.repo.branch ?? 'detached HEAD'}</span>
			{#if vm.status.worktrees.length > 1}
				<span>· {vm.status.worktrees.length} worktrees</span>
			{/if}
		</div>
	{/if}

	<div class="border-border/60 grid min-h-0 gap-0 rounded-xl border lg:grid-cols-[18rem_1fr]">
		<div class="border-border/60 flex min-h-0 flex-col border-b lg:border-r lg:border-b-0">
			<FileTree {vm} />
			<div class="border-border/60 border-t">
				<ReviewList {vm} />
			</div>
		</div>

		<div class="min-h-0">
			{#if vm.selection.kind === 'diff' && vm.diffText !== null}
				<DiffView diff={vm.diffText} truncated={vm.diffTruncated} />
			{:else if vm.selection.kind === 'file' && vm.fileContent !== null}
				<pre
					class="overflow-auto px-3 py-2 font-mono text-[0.7rem] leading-snug">{vm.fileContent}</pre>
			{:else}
				<p class="text-muted-foreground px-3 py-3 text-xs">
					Pick a file to read it, or a change to see its diff.
				</p>
			{/if}
		</div>
	</div>
{/if}
