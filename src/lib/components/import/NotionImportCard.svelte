<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import { session } from '#lib/stores/session.svelte.js';
	import {
		importNotion,
		NOTION_DEFAULT_SPACE,
		notionColumnsByDatabase,
		notionImportErrorMessage,
		notionLeftOut,
		validateNotionZip,
		type NotionImportReport
	} from '#lib/vault/notion-import.js';

	const LIST_LIMIT = 50;

	// Closed until asked for: the picker below is the page's second file input,
	// and nothing here talks to the server before a ZIP is chosen.
	let open = $state(false);
	let file = $state<File | null>(null);
	let fileError = $state<string | null>(null);
	let spaceName = $state(NOTION_DEFAULT_SPACE);
	let busy = $state<'check' | 'import' | null>(null);
	let error = $state<string | null>(null);
	let preview = $state<NotionImportReport | null>(null);
	let result = $state<NotionImportReport | null>(null);

	const report = $derived(result ?? preview);
	const space = $derived(spaceName.trim());
	const leftOut = $derived(report ? notionLeftOut(report.files) : []);
	const leftOutCount = $derived(leftOut.reduce((sum, group) => sum + group.entries.length, 0));
	const databases = $derived(report ? notionColumnsByDatabase(report.columns) : []);

	function plural(count: number, one: string, many = `${one}s`): string {
		return `${count.toLocaleString()} ${count === 1 ? one : many}`;
	}

	/** A report describes one ZIP and one Space name; changing either voids it. */
	function clearReports() {
		preview = null;
		result = null;
		error = null;
	}

	function pick(list: FileList | null) {
		const picked = list?.[0];
		if (!picked) return;
		clearReports();
		fileError = validateNotionZip(picked);
		file = fileError ? null : picked;
	}

	async function run(dryRun: boolean) {
		if (!file || !space || busy) return;
		busy = dryRun ? 'check' : 'import';
		error = null;
		try {
			const next = await importNotion(session.api, file, { space, dryRun, onConflict: 'skip' });
			if (dryRun) preview = next;
			else result = next;
		} catch (cause) {
			error = notionImportErrorMessage(cause);
		} finally {
			busy = null;
		}
	}

	function reset() {
		file = null;
		fileError = null;
		clearReports();
	}
</script>

{#if !open}
	<button
		type="button"
		class="flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-card/40 p-4 text-left text-sm transition-colors hover:border-primary"
		aria-expanded="false"
		onclick={() => (open = true)}
	>
		<span>
			<span class="font-medium">Moving from Notion?</span>
			<span class="text-muted-foreground block"
				>Import a Notion export: pages become notes, databases become tables and links keep working.</span
			>
		</span>
		<span aria-hidden="true">→</span>
	</button>
{:else}
	<section
		class="flex flex-col gap-4 rounded-xl border border-border/70 bg-card/40 p-5"
		aria-labelledby="notion-import-title"
		data-testid="notion-import"
	>
		<div>
			<h2 id="notion-import-title" class="font-medium">Import from Notion</h2>
			<p class="text-muted-foreground mt-1 text-sm">
				In Notion, choose Export → Markdown &amp; CSV, with subpages included, and pick the ZIP it
				downloads (up to 200 MB). Nothing is written until you have seen the check.
			</p>
		</div>

		{#if !result}
			<div class="grid gap-4 sm:grid-cols-2">
				<div>
					<label class="text-sm font-medium" for="notion-zip">Notion export (.zip)</label>
					<input
						id="notion-zip"
						data-testid="notion-zip-input"
						class="border-input bg-background mt-2 block w-full rounded-lg border px-3 py-2 text-sm"
						type="file"
						accept=".zip,application/zip,application/x-zip-compressed"
						disabled={busy !== null}
						onchange={(event) => pick(event.currentTarget.files)}
					/>
					{#if fileError}<p class="text-destructive mt-2 text-sm" role="alert">{fileError}</p>{/if}
				</div>
				<div>
					<label class="text-sm font-medium" for="notion-space">Space name</label>
					<Input
						id="notion-space"
						class="mt-2"
						bind:value={spaceName}
						disabled={busy !== null}
						oninput={clearReports}
					/>
					<p class="text-muted-foreground mt-2 text-xs">
						Everything lands in this Space. It is created if it does not exist.
					</p>
				</div>
			</div>
		{/if}

		{#if busy}
			<p class="text-muted-foreground text-sm" aria-live="polite">
				{busy === 'check'
					? 'Checking the export…'
					: 'Importing… large exports take a few minutes. Keep this tab open.'}
			</p>
		{/if}
		{#if error}<StatePanel {error} />{/if}

		{#if report}
			<div class="flex flex-col gap-3" data-testid="notion-report">
				<h3 class="font-medium">
					{report.dryRun ? 'Check: nothing has been written yet' : 'Import finished'}
				</h3>
				<p class="text-sm" data-testid="notion-counts">
					{plural(report.pages, 'page')} · {plural(report.databases, 'database')} ·
					{plural(report.rows, 'row')} · {plural(report.attachments, 'attachment')}
				</p>
				{#if !report.dryRun}
					<p class="text-sm" data-testid="notion-totals">
						{report.written.toLocaleString()} written · {report.skipped.toLocaleString()} skipped ·
						<span class:text-destructive={report.failed > 0}
							>{report.failed.toLocaleString()} failed</span
						>
					</p>
				{/if}
				<p class="text-sm" data-testid="notion-links">
					Links: {report.links.resolved.toLocaleString()} resolved ·
					{report.links.external.toLocaleString()} external ·
					{report.links.unresolved.toLocaleString()} unresolved
				</p>

				{#if report.warnings.length}
					<ul
						class="grid gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
						data-testid="notion-warnings"
					>
						{#each report.warnings as warning, index (index)}<li>{warning}</li>{/each}
					</ul>
				{/if}

				{#if report.links.unresolved > 0}
					<details class="rounded-lg bg-muted/40 p-3 text-sm" data-testid="notion-unresolved">
						<summary class="cursor-pointer font-medium">
							{plural(report.links.unresolved, 'unresolved link')}: kept as plain text
						</summary>
						<ul class="mt-2 grid gap-1 text-xs">
							{#each report.links.unresolvedList as link, index (index)}
								<li>
									<span class="font-mono">{link.page}</span>
									<span class="text-muted-foreground">→</span>
									<span class="font-mono">{link.target}</span>
								</li>
							{/each}
							{#if report.links.unresolved > report.links.unresolvedList.length}
								<li class="text-muted-foreground">
									and {(
										report.links.unresolved - report.links.unresolvedList.length
									).toLocaleString()} more
								</li>
							{/if}
						</ul>
					</details>
				{/if}

				{#if databases.length}
					<details class="rounded-lg bg-muted/40 p-3 text-sm" data-testid="notion-columns" open>
						<summary class="cursor-pointer font-medium">
							Database columns · {plural(report.columns.length, 'column')}
						</summary>
						{#each databases as database (database.database)}
							<p class="mt-3 text-xs font-medium">{database.database}</p>
							<ul class="mt-1 grid gap-0.5 text-xs">
								{#each database.columns as column, index (index)}
									<li>{column.name} <span class="text-muted-foreground">· {column.type}</span></li>
								{/each}
							</ul>
						{/each}
					</details>
				{/if}

				{#if report.views.length}
					<div class="rounded-lg bg-muted/40 p-3 text-sm" data-testid="notion-views">
						<p class="font-medium">
							{report.dryRun ? 'Table views that will be created' : 'Table views created'}
						</p>
						<ul class="mt-2 grid gap-1">
							{#each report.views as view, index (index)}
								<li>
									{#if view.id}
										<a class="underline" href={`/vault/table?view=${encodeURIComponent(view.id)}`}
											>{view.name}</a
										>
									{:else}{view.name}{/if}
									<span class="text-muted-foreground font-mono text-xs">· {view.folder}</span>
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				{#if report.collisions.length}
					<details class="rounded-lg bg-muted/40 p-3 text-sm" data-testid="notion-collisions">
						<summary class="cursor-pointer font-medium">
							{plural(report.collisions.length, 'name clash', 'name clashes')}: saved under a new
							name
						</summary>
						<ul class="mt-2 grid gap-1 text-xs">
							{#each report.collisions.slice(0, LIST_LIMIT) as clash, index (index)}
								<li>
									<span class="font-mono">{clash.from}</span>
									<span class="text-muted-foreground">→</span>
									<span class="font-mono">{clash.to}</span>
								</li>
							{/each}
							{#if report.collisions.length > LIST_LIMIT}
								<li class="text-muted-foreground">
									and {report.collisions.length - LIST_LIMIT} more
								</li>
							{/if}
						</ul>
					</details>
				{/if}

				{#if leftOut.length}
					<details class="rounded-lg bg-muted/40 p-3 text-sm" data-testid="notion-left-out">
						<summary class="cursor-pointer font-medium">
							{plural(leftOutCount, 'file')} left out
						</summary>
						{#each leftOut as group (group.status)}
							<p class="mt-3 text-xs font-medium">{group.label} · {group.entries.length}</p>
							<ul class="text-muted-foreground mt-1 grid gap-0.5 font-mono text-xs">
								{#each group.entries.slice(0, LIST_LIMIT) as entry, index (index)}
									<li class="truncate">{entry}</li>
								{/each}
								{#if group.entries.length > LIST_LIMIT}
									<li>and {group.entries.length - LIST_LIMIT} more</li>
								{/if}
							</ul>
						{/each}
					</details>
				{/if}
			</div>
		{/if}

		<div class="flex flex-wrap gap-2">
			{#if result}
				{#if result.spaceSlug}
					<Button href={`/vault?space=${encodeURIComponent(result.spaceSlug)}`}>
						Open the {space} Space
					</Button>
				{/if}
				<Button variant="outline" onclick={reset}>Import another export</Button>
			{:else if preview}
				<Button disabled={busy !== null} onclick={() => void run(false)}>
					{busy === 'import' ? 'Importing…' : 'Import'}
				</Button>
				<Button variant="outline" disabled={busy !== null} onclick={() => void run(true)}>
					Check again
				</Button>
			{:else}
				<Button disabled={!file || !space || busy !== null} onclick={() => void run(true)}>
					{busy === 'check' ? 'Checking…' : 'Check'}
				</Button>
			{/if}
		</div>
	</section>
{/if}
