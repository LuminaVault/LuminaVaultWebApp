<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import PageHeader from '#lib/components/parity/PageHeader.svelte';
	import {
		SKIP_REASON_LABELS,
		STATUS_LABELS,
		VaultImportViewModel
	} from '#lib/import/markdown-folder/vault-import.svelte.js';
	import type { SpacePlan } from '#lib/import/markdown-folder/plan.js';
	import type { FileStatus } from '#lib/import/markdown-folder/run.js';
	import { teamsStore } from '#lib/teams/teams.svelte.js';
	import { onDestroy, onMount } from 'svelte';

	const vm = new VaultImportViewModel();
	onMount(() => {
		void vm.checkVault();
		void vm.loadSpaces();
	});
	// Without the page there is no progress, no Stop button and no report.
	onDestroy(() => vm.cancel());

	/** Statuses shown as result totals, in reading order. */
	const TOTAL_ORDER: FileStatus[] = [
		'imported',
		'updated',
		'unchanged',
		'exists',
		'collision',
		'failed'
	];
	const LIST_LIMIT = 50;

	function size(bytes: number): string {
		if (bytes < 1_024) return `${bytes} B`;
		if (bytes < 1_048_576) return `${Math.round(bytes / 1_024)} KB`;
		return `${(bytes / 1_048_576).toFixed(1)} MB`;
	}

	/** The line under a Space in the review: where it lands and what shares it. */
	function spaceNote(space: SpacePlan, existingName?: string): string {
		return [
			space.isRoot ? 'Notes at the top of the vault' : null,
			existingName ? `Adds to your existing Space “${existingName}”` : 'New Space',
			space.mergedFrom.length ? `folders ${space.mergedFrom.join(', ')} share this Space` : null
		]
			.filter(Boolean)
			.join(' · ');
	}

	function plural(n: number, one: string, many = `${one}s`): string {
		return `${n.toLocaleString()} ${n === 1 ? one : many}`;
	}

	const percent = $derived(
		vm.progress && vm.progress.total > 0
			? Math.round((vm.progress.done / vm.progress.total) * 100)
			: 0
	);
</script>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-6">
	<PageHeader
		title="Import an Obsidian vault"
		description="Bring your notes over with their folders and links. Nothing is sent until you confirm."
	/>

	{#if vm.teamVaultName !== null}
		<section
			class="rounded-xl border border-border/70 bg-card/40 p-6"
			data-testid="team-vault-notice"
		>
			<p class="font-medium">“{vm.teamVaultName}” is a team vault</p>
			<p class="text-muted-foreground mt-1 text-sm">
				Imports go to your personal vault. Switch to it to continue.
			</p>
			{#if vm.personalVaultId}
				{@const id = vm.personalVaultId}
				<Button class="mt-4" onclick={() => teamsStore.selectVault(id)}
					>Switch to my personal vault</Button
				>
			{/if}
		</section>
	{:else if vm.vaultUnknown}
		<section class="rounded-xl border border-border/70 bg-card/40 p-6 text-sm">
			{#if teamsStore.isLoading}
				<p class="text-muted-foreground">Checking which vault is open…</p>
			{:else}
				<p role="alert">Could not check which vault is open.</p>
				<Button class="mt-4" variant="outline" onclick={() => void vm.checkVault()}
					>Try again</Button
				>
			{/if}
		</section>
	{:else if vm.step === 'pick'}
		<section class="rounded-xl border border-border/70 bg-card/40 p-6">
			<ul class="text-muted-foreground mb-5 grid gap-2 text-sm">
				<li>
					Each top-level folder becomes a Space. Notes at the top of the vault go to a Space named
					after the vault.
				</li>
				<li>
					Subfolders are kept inside each Space, and <code>[[links]]</code> between notes keep working.
				</li>
				<li>
					Images come along. Obsidian settings (<code>.obsidian</code>), PDFs and other attachments
					are left out. You'll see a full list before anything is imported.
				</li>
				<li>Your notes stay in Obsidian. Importing copies them; it never changes the vault.</li>
			</ul>
			<label
				class="border-border hover:border-primary flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors"
			>
				<span class="text-lg font-medium">Choose your vault folder</span>
				<span class="text-muted-foreground mt-1 text-sm">
					The folder you open in Obsidian. Files are read in your browser first.
				</span>
				<input
					class="sr-only"
					type="file"
					webkitdirectory
					multiple
					data-testid="vault-folder-input"
					onchange={(event) => vm.pick(event.currentTarget.files)}
				/>
			</label>
			{#if vm.error}<p class="text-destructive mt-3 text-sm" role="alert">{vm.error}</p>{/if}
		</section>
	{:else if vm.step === 'review' && vm.plan}
		{@const plan = vm.plan}
		<section
			class="flex flex-col gap-4 rounded-xl border border-border/70 bg-card/40 p-6"
			aria-labelledby="review-heading"
		>
			<div>
				<h2 id="review-heading" class="text-lg font-semibold">Review “{plan.vaultName}”</h2>
				<p class="text-muted-foreground text-sm">
					{plural(plan.noteCount, 'note')} in {plural(plan.spaces.length, 'Space')} · {size(
						plan.bytes
					)}
				</p>
				{#if vm.selectedImages.length}
					<p class="text-muted-foreground text-sm" data-testid="import-images">
						{plural(vm.selectedImages.length, 'image')} · {size(
							vm.selectedImages.reduce((n, image) => n + image.source.size, 0)
						)}
					</p>
				{/if}
			</div>

			<table class="w-full text-sm">
				<thead class="text-muted-foreground text-left text-xs">
					<tr>
						<th class="w-8 py-2"><span class="sr-only">Import</span></th>
						<th class="py-2">Space</th>
						<th class="py-2 text-right">Notes</th>
						<th class="hidden py-2 text-right sm:table-cell">Size</th>
					</tr>
				</thead>
				<tbody>
					{#each plan.spaces as space (space.slug)}
						{@const existing = vm.existingFor(space)}
						<tr class="border-t border-border/60">
							<td class="py-2 align-top">
								<input
									type="checkbox"
									checked={!vm.excluded.has(space.slug)}
									onchange={() => vm.toggle(space.slug)}
									aria-label={`Import ${space.name}`}
								/>
							</td>
							<td class="py-2">
								<span class="font-medium">{space.name}</span>
								<span class="text-muted-foreground block text-xs"
									>{spaceNote(space, existing?.name)}</span
								>
							</td>
							<td class="py-2 text-right tabular-nums">{space.files.length.toLocaleString()}</td>
							<td class="text-muted-foreground hidden py-2 text-right tabular-nums sm:table-cell">
								{size(space.bytes)}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>

			{#if plan.collisions.length}
				<details class="rounded-lg bg-muted/40 p-3 text-sm">
					<summary class="cursor-pointer font-medium">
						{plural(plan.collisions.length, 'name clash', 'name clashes')}: only the first of each
						is imported
					</summary>
					<p class="text-muted-foreground mt-2 text-xs">
						These names become the same file in LuminaVault (names are lowercased and spaces become
						dashes). Rename one in Obsidian to import both.
					</p>
					<ul class="mt-2 grid gap-1">
						{#each plan.collisions.slice(0, LIST_LIMIT) as clash (clash.savedPath)}
							<li>
								<span class="font-mono text-xs">{clash.kept}</span> is kept;
								<span class="font-mono text-xs">{clash.dropped.join(', ')}</span> is left out
							</li>
						{/each}
					</ul>
				</details>
			{/if}

			{#if vm.skippedByReason.length}
				<details class="rounded-lg bg-muted/40 p-3 text-sm" data-testid="skipped-files">
					<summary class="cursor-pointer font-medium">
						{plural(plan.skipped.length, 'file')} left out
					</summary>
					{#each vm.skippedByReason as [reason, paths] (reason)}
						<p class="mt-3 text-xs font-medium">{SKIP_REASON_LABELS[reason]} · {paths.length}</p>
						<ul class="text-muted-foreground mt-1 grid gap-0.5 font-mono text-xs">
							{#each paths.slice(0, LIST_LIMIT) as path (path)}<li class="truncate">
									{path}
								</li>{/each}
							{#if paths.length > LIST_LIMIT}<li>and {paths.length - LIST_LIMIT} more</li>{/if}
						</ul>
					{/each}
				</details>
			{/if}

			<fieldset class="grid gap-2 text-sm">
				<legend class="mb-1 font-medium"
					>If a note or image with the same name is already in LuminaVault</legend
				>
				<label class="flex items-start gap-2">
					<input type="radio" name="on-conflict" value="skip" bind:group={vm.onConflict} />
					<span
						>Keep mine <span class="text-muted-foreground">(recommended for a first import)</span
						></span
					>
				</label>
				<label class="flex items-start gap-2">
					<input type="radio" name="on-conflict" value="overwrite" bind:group={vm.onConflict} />
					<span
						>Replace it with the vault's version <span class="text-muted-foreground"
							>(to bring over edits made in Obsidian since the last import)</span
						></span
					>
				</label>
			</fieldset>

			<div class="flex flex-wrap gap-2">
				<Button disabled={vm.selectedNoteCount === 0} onclick={() => void vm.start()}>
					Import {plural(vm.selectedNoteCount, 'note')}{vm.selectedImages.length
						? ` and ${plural(vm.selectedImages.length, 'image')}`
						: ''}
				</Button>
				<Button variant="outline" onclick={() => vm.reset()}>Choose another folder</Button>
			</div>
		</section>
	{:else if vm.step === 'running' && vm.progress}
		<section class="rounded-xl border border-border/70 bg-card/40 p-6" aria-live="polite">
			<p class="font-medium">
				{vm.progress.waiting ? 'Waiting for the server, then importing' : 'Importing'}{vm.progress
					.images
					? ' images'
					: ''}{vm.progress.space ? ` into ${vm.progress.space}` : ''}… {vm.progress.done.toLocaleString()}
				of {vm.progress.total.toLocaleString()}
			</p>
			<progress class="mt-3 h-2 w-full" max="100" value={percent} aria-label="Import progress"
			></progress>
			<p class="text-muted-foreground mt-2 text-xs">
				Stay on this page: leaving it stops the import. Stopping is safe: running the import again
				skips what is already in.
			</p>
			<Button class="mt-4" variant="outline" onclick={() => vm.cancel()}
				>Stop after this batch</Button
			>
		</section>
	{:else if vm.step === 'done' && vm.report}
		{@const report = vm.report}
		<section
			class="flex flex-col gap-4 rounded-xl border border-border/70 bg-card/40 p-6"
			aria-labelledby="done-heading"
		>
			<h2 id="done-heading" class="text-lg font-semibold">
				{report.stopped ? 'Import stopped' : 'Import finished'}
			</h2>
			{#if report.stopped}
				<p class="text-destructive text-sm" role="alert">
					{report.stopped.reason === 'cancelled'
						? 'You stopped the import.'
						: report.stopped.message}
					Run it again to finish; what is already in is skipped.
				</p>
			{/if}

			<dl class="flex flex-wrap gap-2 text-sm" data-testid="import-totals">
				{#each TOTAL_ORDER as status (status)}
					{#if vm.totals[status]}
						<div class="rounded-lg bg-muted/40 px-3 py-1.5">
							<dt class="text-muted-foreground inline">{STATUS_LABELS[status]}</dt>
							<dd class="inline font-medium tabular-nums">{vm.totals[status]?.toLocaleString()}</dd>
						</div>
					{/if}
				{/each}
			</dl>

			<ul class="grid gap-2 text-sm">
				{#each report.spaces as space (space.slug)}
					<li
						class="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2"
					>
						{#if space.spaceID}
							<a
								class="font-medium underline-offset-4 hover:underline"
								href={resolve(`spaces/${space.spaceID}`)}>{space.name}</a
							>
						{:else}
							<span class="font-medium">{space.name}</span>
						{/if}
						<span class="text-muted-foreground text-xs">
							{Object.entries(space.counts)
								.map(([status, n]) => `${STATUS_LABELS[status as FileStatus]} ${n}`)
								.join(' · ') || 'Not reached'}
						</span>
					</li>
				{/each}
			</ul>

			{#if vm.needsAttention.length}
				<details class="rounded-lg bg-muted/40 p-3 text-sm" open={vm.needsAttention.length <= 10}>
					<summary class="cursor-pointer font-medium"
						>{plural(vm.needsAttention.length, 'note')} to check</summary
					>
					<ul class="mt-2 grid gap-1">
						{#each vm.needsAttention.slice(0, LIST_LIMIT) as file (file.path)}
							<li class="flex flex-wrap justify-between gap-2">
								<span class="truncate font-mono text-xs">{file.path}</span>
								<span class="text-muted-foreground text-xs">
									{STATUS_LABELS[file.status]}{file.status === 'exists' && file.savedPath
										? ` (${file.savedPath} was left as it is)`
										: ''}
								</span>
							</li>
						{/each}
					</ul>
				</details>
			{/if}

			{#if report.images.added || report.images.existing || report.images.failed.length}
				<p class="text-sm" data-testid="image-totals">
					{plural(report.images.added, 'image')}
					{vm.onConflict === 'overwrite' ? 'added or replaced' : 'added'}{report.images.existing
						? ` · ${report.images.existing.toLocaleString()} already there`
						: ''}{report.images.failed.length
						? ` · ${report.images.failed.length.toLocaleString()} refused by the server`
						: ''}
				</p>
			{/if}
			{#if report.images.failed.length}
				<ul class="text-muted-foreground grid gap-0.5 font-mono text-xs">
					{#each report.images.failed.slice(0, LIST_LIMIT) as path (path)}<li class="truncate">
							{path}
						</li>{/each}
					{#if report.images.failed.length > LIST_LIMIT}<li>
							and {report.images.failed.length - LIST_LIMIT} more
						</li>{/if}
				</ul>
			{/if}
			<p class="text-muted-foreground text-xs">
				PDFs, canvases and other attachments were not imported.
			</p>
			<div class="flex flex-wrap gap-2">
				<Button onclick={() => vm.again()}>Run again</Button>
				<Button variant="outline" onclick={() => vm.reset()}>Import another vault</Button>
			</div>
		</section>
	{/if}
</div>
