<script lang="ts">
	/**
	 * What you have put in the vault, newest first.
	 *
	 * The feed exists to make capture feel like it landed somewhere. A save
	 * that vanishes into a toast teaches people the app might be losing
	 * things; a row appearing under the composer teaches them it is not.
	 *
	 * Rows are deliberately thin — title, kind, when. Reading is the vault
	 * page's job, so a row is a link to it rather than an expander.
	 */
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { formatDateTime } from '#lib/parity/format.js';
	import type { VaultFile } from '#lib/parity/types.js';
	import type { VaultFeed } from '#lib/vault/vault-feed.svelte.js';
	import VaultRowActions from '#lib/components/vault/VaultRowActions.svelte';
	import { session } from '#lib/stores/session.svelte.js';
	import type { components } from '#lib/types/generated/api.js';
	import { FileText, Image, Link, Paperclip } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	type SpaceDTO = components['schemas']['SpaceDTO'];

	let { feed }: { feed: VaultFeed } = $props();

	let spaces = $state<SpaceDTO[]>([]);
	let filing = $state<string | null>(null);

	onMount(() => {
		void session.api
			.request<{ spaces: SpaceDTO[] }>('/v1/spaces')
			.then((response) => (spaces = response.spaces))
			.catch(() => {});
	});

	/**
	 * The server may suggest a Space for an unfiled save. It is only a
	 * suggestion until the user takes it — then it is the same move as filing
	 * by hand, into `<slug>/<name>`.
	 */
	function suggestionFor(file: VaultFile): SpaceDTO | null {
		// The server only sends a suggestion while the file is unfiled.
		const suggested = file.metadata?.suggestedSpaceId;
		return spaces.find((space) => space.id === suggested) ?? null;
	}

	async function fileInto(file: VaultFile, space: SpaceDTO) {
		filing = file.path;
		const moved = await feed.rename(file.path, `${space.slug}/${basename(file.path)}`);
		filing = null;
		if (moved) toast.success(`Filed in ${space.name}.`);
		else toast.error(feed.error ?? 'Could not file that.');
	}

	function basename(path: string): string {
		return path.slice(path.lastIndexOf('/') + 1);
	}

	/**
	 * A link's filename carries its host, because `LinkCaptureService` builds
	 * the path as `<space>/<stamp>-<host>-<uuid8>.md`. That is the only title
	 * available until enrichment rewrites the file.
	 */
	function titleOf(file: VaultFile): string {
		const title = file.metadata?.title;
		if (title && title.trim()) return title;
		return basename(file.path).replace(/\.[^.]+$/, '');
	}

	function isMarkdown(file: VaultFile): boolean {
		return file.contentType.startsWith('text/');
	}

	function isImage(file: VaultFile): boolean {
		return file.contentType.startsWith('image/');
	}
	/**
	 * Deduplicate rows with identical canonical titles & timestamps (e.g.
	 * repeated "AI Cohort Scoreboard" saves) and strip raw `.md` extensions.
	 */
	const visibleFiles = $derived.by(() => {
		const seen = new Set<string>();
		const out: VaultFile[] = [];
		for (const file of feed.files) {
			const cleanTitle = titleOf(file).trim().toLowerCase();
			const stamp = (file.createdAt ?? '').slice(0, 16);
			const key = `${cleanTitle}|${stamp}`;
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(file);
		}
		return out;
	});
</script>

{#if feed.loading}
	<StatePanel loading />
{:else if feed.isEmpty}
	<StatePanel
		empty
		emptyTitle="Your vault is empty"
		emptyDescription="Whatever you put in the box above lands here."
	/>
{:else}
	{#if feed.error}
		<!-- Rows are still on screen; this says the last refresh did not land
		     rather than replacing what you were reading with an error. -->
		<p class="text-muted-foreground mb-2 text-xs">Could not refresh: {feed.error}</p>
	{/if}

	<ul class="flex flex-col gap-2">
		{#each visibleFiles as file (file.path)}
			{@const enriching = feed.isEnriching(file)}
			{@const suggestion = suggestionFor(file)}
			<li
				class="group border-border/60 hover:border-primary/40 bg-background/40 flex items-start gap-2 rounded-xl border px-3 py-2.5 transition-colors"
			>
				<a
					href="{resolve('vault')}?path={encodeURIComponent(file.path)}"
					data-sveltekit-preload-data="false"
					class="flex min-w-0 flex-1 items-start gap-3"
				>
					<span class="text-primary mt-0.5 shrink-0" aria-hidden="true">
						{#if isImage(file)}
							<Image class="size-4" />
						{:else if enriching}
							<Link class="size-4" />
						{:else if isMarkdown(file)}
							<FileText class="size-4" />
						{:else}
							<Paperclip class="size-4" />
						{/if}
					</span>

					<span class="min-w-0 flex-1">
						<span class="block truncate text-sm font-medium">{titleOf(file)}</span>
						<span class="text-muted-foreground block truncate text-xs">
							{#if file.pendingLabel}
								{file.pendingLabel}
							{:else if enriching}
								Fetching the page…
							{:else}
								{formatDateTime(file.createdAt)}
							{/if}
						</span>
					</span>
				</a>

				{#if suggestion && !file.pendingLabel}
					<Button
						variant="ghost"
						size="sm"
						class="text-primary shrink-0 px-2 text-xs"
						disabled={filing === file.path}
						onclick={() => void fileInto(file, suggestion)}
						title="Suggested from what the note says"
					>
						File in {suggestion.name}?
					</Button>
				{/if}

				<!-- A row that is still being written has no server path to act on
				     yet, so it gets no actions until the real row replaces it. -->
				{#if !file.pendingLabel}
					<!-- Always reachable on touch; on a pointer device the row stays
					     quiet until you are actually on it. -->
					<div
						class="transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
					>
						<VaultRowActions {feed} {file} label={titleOf(file)} />
					</div>
				{/if}
			</li>
		{/each}
	</ul>

	{#if feed.hasMore}
		<div class="mt-3 flex justify-center">
			<Button variant="outline" onclick={() => feed.loadMore()} disabled={feed.loadingMore}>
				{feed.loadingMore ? 'Loading…' : 'Load more'}
			</Button>
		</div>
	{/if}
{/if}
