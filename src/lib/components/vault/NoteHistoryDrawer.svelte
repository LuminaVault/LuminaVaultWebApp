<script lang="ts">
	/**
	 * Backlog E4.4: a note's saved versions, a line diff against what the reader
	 * shows, and "Restore this version". A restore is a new version on the
	 * server, so nothing here can lose history.
	 */
	import { untrack } from 'svelte';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
	import { formatBytes, formatDateTime } from '#lib/parity/format.js';
	import type { VaultFile, VaultHistoryVersion } from '#lib/parity/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { NoteConflictError } from '#lib/vault/editor.js';
	import {
		diffCounts,
		diffLines,
		loadHistory,
		loadVersionText,
		reasonLabel,
		restoreVersion,
		type DiffLine
	} from '#lib/vault/history.js';
	import { toast } from 'svelte-sonner';

	let {
		open = $bindable(false),
		file,
		currentText,
		isText,
		onRestored
	}: {
		open?: boolean;
		file: VaultFile;
		/** What the reader shows now; null when it couldn't be read. */
		currentText: string | null;
		/** Diffs only make sense for text files. */
		isText: boolean;
		onRestored: (file: VaultFile) => void;
	} = $props();

	let versions = $state<VaultHistoryVersion[]>([]);
	let loading = $state(false);
	let loadError = $state<string | null>(null);
	let picked = $state<VaultHistoryVersion | null>(null);
	let pickedText = $state<string | null>(null);
	let pickedLoading = $state(false);
	let pickedError = $state<string | null>(null);
	let restoring = $state(false);
	let request = 0;

	function messageOf(err: unknown, fallback: string): string {
		return isAPIError(err) ? apiErrorMessage(err) : fallback;
	}

	const diff = $derived.by<DiffLine[] | null | undefined>(() => {
		if (!isText || pickedText === null || currentText === null) return undefined;
		return diffLines(pickedText, currentText);
	});
	const counts = $derived(diff ? diffCounts(diff) : null);

	async function load() {
		const mine = ++request;
		loading = true;
		loadError = null;
		picked = null;
		pickedText = null;
		try {
			const list = await loadHistory(session.api, file.path);
			if (mine === request) versions = list;
		} catch (err) {
			if (mine === request) loadError = messageOf(err, 'History is unavailable right now.');
		} finally {
			if (mine === request) loading = false;
		}
	}

	$effect(() => {
		if (open) untrack(() => void load());
	});

	async function pick(version: VaultHistoryVersion) {
		picked = version;
		pickedText = null;
		pickedError = null;
		if (version.deleted || !isText) return;
		const mine = ++request;
		pickedLoading = true;
		try {
			const text = await loadVersionText(session.api, version.sha, file.path);
			if (mine === request) pickedText = text;
		} catch (err) {
			if (mine === request) pickedError = messageOf(err, 'Could not load this version.');
		} finally {
			if (mine === request) pickedLoading = false;
		}
	}

	async function restore() {
		if (!picked || picked.deleted) return;
		restoring = true;
		try {
			const restored = await restoreVersion(session.api, picked.sha, file.path, currentText);
			toast.success(`Restored the version from ${formatDateTime(picked.committedAt)}`);
			open = false;
			onRestored(restored);
		} catch (err) {
			if (err instanceof NoteConflictError) {
				toast.error('This note changed since you opened it. Reopen it, then restore again.');
			} else {
				toast.error(messageOf(err, 'Could not restore this version.'));
			}
		} finally {
			restoring = false;
		}
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content side="right" class="w-full gap-0 sm:max-w-[40rem]" data-testid="note-history">
		<Sheet.Header class="border-b border-border px-5 pt-5 pb-4">
			<Sheet.Title>History</Sheet.Title>
			<Sheet.Description class="truncate">{file.path}</Sheet.Description>
		</Sheet.Header>

		<div class="grid min-h-0 flex-1 grid-rows-[auto_1fr] sm:grid-cols-[14rem_1fr] sm:grid-rows-1">
			<div
				class="max-h-60 overflow-auto border-b border-border sm:max-h-none sm:border-r sm:border-b-0"
			>
				{#if loading}
					<p class="text-muted-foreground p-4 text-sm">Loading history…</p>
				{:else if loadError}
					<p class="text-destructive p-4 text-sm">{loadError}</p>
				{:else if versions.length === 0}
					<p class="text-muted-foreground p-4 text-sm">
						No saved versions yet. History starts with the next save.
					</p>
				{:else}
					<ol>
						{#each versions as version (version.sha)}
							<li>
								<button
									type="button"
									class="hover:bg-muted/40 w-full px-4 py-2.5 text-left text-sm transition-colors {picked?.sha ===
									version.sha
										? 'bg-primary/10'
										: ''}"
									aria-current={picked?.sha === version.sha ? 'true' : undefined}
									onclick={() => void pick(version)}
								>
									<span class="block font-medium">{formatDateTime(version.committedAt)}</span>
									<span class="text-muted-foreground block text-xs">
										{reasonLabel(version)}{#if !version.deleted}
											· {formatBytes(version.sizeBytes)}{/if}
									</span>
								</button>
							</li>
						{/each}
					</ol>
				{/if}
			</div>

			<div class="flex min-h-0 flex-col">
				{#if !picked}
					<p class="text-muted-foreground p-4 text-sm">Pick a version to compare it with now.</p>
				{:else}
					<div class="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
						<p class="text-muted-foreground text-xs">
							{#if picked.deleted}
								The note was deleted here. Pick an earlier version to restore it.
							{:else if counts}
								Since this version: <span class="text-emerald-600 dark:text-emerald-400"
									>+{counts.added}</span
								>
								<span class="text-destructive">−{counts.removed}</span> lines
							{:else if !isText}
								No preview for this file type.
							{/if}
						</p>
						<Button
							size="sm"
							disabled={picked.deleted || restoring || pickedLoading}
							onclick={() => void restore()}
						>
							{restoring ? 'Restoring…' : 'Restore this version'}
						</Button>
					</div>
					<div class="min-h-0 flex-1 overflow-auto p-4">
						{#if pickedLoading}
							<p class="text-muted-foreground text-sm">Loading version…</p>
						{:else if pickedError}
							<p class="text-destructive text-sm">{pickedError}</p>
						{:else if diff === null}
							<p class="text-muted-foreground text-sm">
								Too many changes to compare here. You can still restore it.
							</p>
						{:else if diff}
							<ol class="font-mono text-xs leading-relaxed" aria-label="Changes since this version">
								{#each diff as line, index (index)}
									<li
										class="flex gap-2 whitespace-pre-wrap break-words {line.kind === 'added'
											? 'bg-emerald-500/10'
											: line.kind === 'removed'
												? 'bg-destructive/10'
												: ''}"
									>
										<span class="text-muted-foreground w-3 shrink-0 select-none" aria-hidden="true"
											>{line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ' '}</span
										>
										<span
											><span class="sr-only"
												>{line.kind === 'added'
													? 'Added: '
													: line.kind === 'removed'
														? 'Removed: '
														: ''}</span
											>{line.text}</span
										>
									</li>
								{/each}
							</ol>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	</Sheet.Content>
</Sheet.Root>
