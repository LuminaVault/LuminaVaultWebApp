<script lang="ts">
	import { session } from '#lib/stores/session.svelte.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import { stripFrontmatter } from '#lib/vault/properties.js';

	let { path }: { path: string } = $props();

	let body = $state<string | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	$effect(() => {
		const wanted = path;
		loading = true;
		error = null;
		body = null;
		session.api
			.requestText(parityEndpoints.vault.file(wanted))
			.then((text) => {
				// The rail can be pointed somewhere else while this is in
				// flight; a late response must not overwrite the new target.
				if (wanted !== path) return;
				body = text;
			})
			.catch((err: unknown) => {
				if (wanted !== path) return;
				error = err instanceof Error ? err.message : 'Could not read this file.';
			})
			.finally(() => {
				if (wanted === path) loading = false;
			});
	});
</script>

<StatePanel
	{loading}
	{error}
	empty={!loading && !error && (body?.length ?? 0) === 0}
	emptyTitle="Empty file"
	emptyDescription="There is nothing in this file yet."
>
	{#if body}
		<article class="prose prose-sm dark:prose-invert max-w-none">
			<MarkdownContent source={stripFrontmatter(body)} />
		</article>
	{/if}
</StatePanel>
