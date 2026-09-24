<script lang="ts">
	import type { PreviewStore } from '#lib/chat/preview-store.svelte.js';
	import { previewLabel } from '#lib/chat/preview-target.js';
	import { X } from '@lucide/svelte';
	import PreviewArtifact from './PreviewArtifact.svelte';
	import PreviewToolOutput from './PreviewToolOutput.svelte';
	import PreviewUrl from './PreviewUrl.svelte';
	import PreviewVaultFile from './PreviewVaultFile.svelte';

	let { store }: { store: PreviewStore } = $props();

	// Three discrete widths rather than a drag handle. The desktop rail
	// derives its width from a clamp too; the handle is not what makes it
	// good, and a resizable split would have to re-derive this page's sticky
	// composer and viewport-height maths.
	const widthClass = $derived(
		store.width === 'narrow' ? 'xl:w-80' : store.width === 'wide' ? 'xl:w-[30rem]' : 'xl:w-96'
	);
</script>

{#if store.isOpen && store.target}
	<aside
		class={`border-border/60 bg-background/60 hidden shrink-0 flex-col border-l xl:flex ${widthClass}`}
		aria-label="Preview"
	>
		<header class="border-border/60 flex items-center gap-2 border-b px-3 py-2">
			<h2 class="min-w-0 flex-1 truncate text-xs font-medium">
				{previewLabel(store.target)}
			</h2>
			<button
				type="button"
				class="text-muted-foreground hover:text-foreground"
				aria-label="Close preview"
				onclick={() => store.close()}
			>
				<X class="size-4" aria-hidden="true" />
			</button>
		</header>

		<div class="min-h-0 flex-1 overflow-y-auto p-3">
			{#if store.target.kind === 'artifact'}
				<PreviewArtifact id={store.target.id} />
			{:else if store.target.kind === 'vaultFile'}
				<PreviewVaultFile path={store.target.path} />
			{:else if store.target.kind === 'url'}
				<PreviewUrl url={store.target.url} />
			{:else if store.target.kind === 'toolOutput'}
				<PreviewToolOutput runID={store.target.runID} seq={store.target.seq} />
			{/if}
		</div>
	</aside>
{/if}
