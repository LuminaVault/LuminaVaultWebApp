<script lang="ts">
	import Button from '#lib/design/Button.svelte';
	import Dialog from '#lib/design/Dialog.svelte';
	import EmptyState from '#lib/design/EmptyState.svelte';
	import InlineNotice from '#lib/design/InlineNotice.svelte';
	import Input from '#lib/design/Input.svelte';
	import ListRow from '#lib/design/ListRow.svelte';
	import LoadingState from '#lib/design/LoadingState.svelte';
	import Menu from '#lib/design/Menu.svelte';
	import Popover from '#lib/design/Popover.svelte';
	import SearchInput from '#lib/design/SearchInput.svelte';
	import SectionHeader from '#lib/design/SectionHeader.svelte';
	import Sheet from '#lib/design/Sheet.svelte';
	import Tag from '#lib/design/Tag.svelte';

	let theme = $state<'dark' | 'light'>('dark');
	let name = $state('');
	let query = $state('pricing');
	let dialogOpen = $state(false);
	let sheetOpen = $state(false);
	let popoverOpen = $state(false);
	let menuOpen = $state(false);
	let menuNote = $state('No item chosen');

	const swatches = [
		'--ds-bg-canvas',
		'--ds-bg-surface',
		'--ds-bg-subtle',
		'--ds-bg-hover',
		'--ds-border-hairline',
		'--ds-border-strong',
		'--ds-text-primary',
		'--ds-text-secondary',
		'--ds-text-muted',
		'--ds-text-disabled',
		'--ds-accent',
		'--ds-accent-hover',
		'--ds-accent-subtle',
		'--ds-accent-ink',
		'--ds-danger',
		'--ds-warning',
		'--ds-success'
	];

	let root = $state<HTMLElement | null>(null);
	let resolved = $state<Record<string, string>>({});

	$effect(() => {
		const current = theme;
		if (!root) return;
		void current;
		const style = getComputedStyle(root);
		const next: Record<string, string> = {};
		for (const token of swatches) next[token] = style.getPropertyValue(token).trim();
		resolved = next;
	});
</script>

<svelte:head>
	<title>Design gallery</title>
</svelte:head>

<div class="lv-ds" data-theme={theme} bind:this={root} style="min-height: 100vh">
	<div style="max-width: 1040px; margin: 0 auto; padding: 36px 24px 80px">
		<div class="lv-ds-section-head">
			<div>
				<p class="lv-ds-meta" style="margin: 0 0 6px">Dev only · not linked from the app</p>
				<h1 class="lv-ds-page-title">Design gallery</h1>
			</div>
			<div
				style="display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--ds-border-hairline); border-radius: var(--ds-radius-sm); background: var(--ds-bg-subtle)"
			>
				<button
					type="button"
					class="lv-ds-btn lv-ds-btn-ghost"
					style="height: 26px"
					aria-pressed={theme === 'dark'}
					onclick={() => (theme = 'dark')}>Graphite</button
				>
				<button
					type="button"
					class="lv-ds-btn lv-ds-btn-ghost"
					style="height: 26px"
					aria-pressed={theme === 'light'}
					onclick={() => (theme = 'light')}>Warm Paper</button
				>
			</div>
		</div>

		<section style="margin: 32px 0">
			<SectionHeader title="Color" />
			<div
				style="display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px"
			>
				{#each swatches as token (token)}
					<div class="lv-ds-swatch">
						<div class="lv-ds-swatch-color" style="background: var({token})"></div>
						<div class="lv-ds-swatch-info">
							<div class="lv-ds-mono" style="font-size: 12px">{token}</div>
							<div class="lv-ds-meta">{resolved[token] || ' '}</div>
						</div>
					</div>
				{/each}
			</div>
			<p class="lv-ds-snippet" style="margin-top: 12px">
				Primary label on accent:
				<span
					class="lv-ds-tabular"
					style="display: inline-block; margin-left: 8px; padding: 4px 8px; border-radius: 4px; background: var(--ds-accent); color: var(--ds-accent-ink); font-weight: 500"
					>Accent ink</span
				>
			</p>
		</section>

		<section style="margin: 32px 0">
			<SectionHeader title="Type" />
			<p class="lv-ds-page-title">Page title · 22</p>
			<p class="lv-ds-editor-h1">Editor heading</p>
			<p class="lv-ds-editor-body">
				Editor body at 15.5px. A calm Markdown note with a 68-character measure and no display
				serif.
			</p>
			<p class="lv-ds-body">Body chrome at 14px.</p>
			<p class="lv-ds-snippet">Snippet at 13px, secondary color.</p>
			<p class="lv-ds-meta">Meta · 12 Jan 2027 · tabular 1280</p>
			<p class="lv-ds-mono lv-ds-meta">const shortcut = true; <span class="lv-ds-kbd">⌘K</span></p>
		</section>

		<section style="margin: 32px 0">
			<SectionHeader title="Buttons">
				{#snippet action()}
					<Button variant="ghost" onclick={() => (dialogOpen = true)}>Open dialog</Button>
				{/snippet}
			</SectionHeader>
			<div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
				<Button>Primary</Button>
				<Button variant="secondary">Secondary</Button>
				<Button variant="ghost">Ghost</Button>
				<Button variant="destructive">Delete note</Button>
				<Button variant="icon" aria-label="More">···</Button>
				<Button disabled>Primary off</Button>
				<Button variant="secondary" disabled>Secondary off</Button>
				<Button variant="icon" disabled aria-label="Voice unavailable">Mic</Button>
			</div>
		</section>

		<section style="margin: 32px 0">
			<SectionHeader title="Fields" />
			<div style="display: grid; gap: 12px; max-width: 420px">
				<Input label="Title" placeholder="Untitled note" bind:value={name} />
				<SearchInput bind:value={query} placeholder="Search notes" />
			</div>
		</section>

		<section style="margin: 32px 0">
			<SectionHeader title="Tags" />
			<div style="display: flex; gap: 8px; flex-wrap: wrap">
				<Tag>Reading</Tag>
				<Tag tone="accent">Linked</Tag>
				<Tag tone="warning">Conflict</Tag>
				<Tag tone="danger">Failed</Tag>
				<Tag tone="success">Saved</Tag>
			</div>
		</section>

		<section style="margin: 32px 0">
			<SectionHeader title="Recent notes" />
			<div class="lv-ds-rows">
				<ListRow
					title="Pricing architecture"
					snippet="Keep a single 7-day trial. No feature gating during the trial."
					meta="Jan 2"
				/>
				<ListRow
					title="Onboarding flow"
					snippet="Day 1 import, then the first note the person actually writes."
					meta="Dec 28"
				/>
				<ListRow
					title="Export ownership"
					snippet="Markdown and ZIP, one click, on the paywall."
					meta="Dec 12"
				/>
			</div>
		</section>

		<section style="margin: 32px 0; display: grid; gap: 12px">
			<SectionHeader title="Notices" />
			<InlineNotice>
				<strong>Sync conflict.</strong> This note changed on another device. Keep this copy or review
				the other one.
			</InlineNotice>
			<InlineNotice tone="danger"
				><strong>Could not save.</strong> The server rejected the write.</InlineNotice
			>
			<InlineNotice tone="info"
				><strong>Indexed.</strong> Backlinks for this note are ready.</InlineNotice
			>
			<EmptyState message="No notes in this space yet." actionLabel="New note" />
			<LoadingState />
			<LoadingState variant="inline" label="Saving" />
		</section>

		<section class="lv-ds-note" style="margin: 32px 0">
			<SectionHeader title="Reading width" />
			<h2 class="lv-ds-editor-h1">Pricing architecture</h2>
			<p class="lv-ds-editor-body">
				Keep a single 7-day trial converting to a flat monthly subscription, with no complex feature
				gating during the trial period.
			</p>
			<p class="lv-ds-editor-body">
				Highlight one-click full Markdown and ZIP export on the paywall so people never worry about
				lock-in.
			</p>
		</section>

		<section
			style="display: flex; gap: 8px; align-items: center; margin-top: 8px; padding: 10px 12px; border: 1px solid var(--ds-border-hairline); border-radius: var(--ds-radius-md); background: var(--ds-bg-surface)"
		>
			<span class="lv-ds-snippet" style="flex: 1">Ask the vault</span>
			<Button variant="icon" disabled aria-label="Voice unavailable">Mic</Button>
			<Button disabled>Send</Button>
			<Button variant="secondary" onclick={() => (sheetOpen = true)}>Sheet</Button>
			<Popover label="Note details" bind:open={popoverOpen}>
				{#snippet trigger()}
					<Button variant="secondary" onclick={() => (popoverOpen = !popoverOpen)}>Popover</Button>
				{/snippet}
				<p class="lv-ds-snippet" style="margin: 4px">Updated Jan 2. One space, no nested card.</p>
				<Button variant="ghost" data-autofocus onclick={() => (popoverOpen = false)}>Close</Button>
			</Popover>
			<Menu
				label="Note actions"
				bind:open={menuOpen}
				items={[
					{ label: 'Duplicate', onSelect: () => (menuNote = 'Duplicated') },
					{ label: 'Move to Reading', onSelect: () => (menuNote = 'Moved') },
					{ label: 'Delete', danger: true, onSelect: () => (menuNote = 'Deleted') }
				]}
			>
				{#snippet trigger()}
					<Button variant="secondary" onclick={() => (menuOpen = !menuOpen)}>Menu</Button>
				{/snippet}
			</Menu>
			<span class="lv-ds-meta">{menuNote}</span>
		</section>
	</div>

	<Dialog title="Move note" bind:open={dialogOpen}>
		<p class="lv-ds-snippet" style="margin: 0 0 16px">Move “Pricing architecture” to Reading.</p>
		<div style="display: flex; justify-content: flex-end; gap: 8px">
			<Button variant="ghost" onclick={() => (dialogOpen = false)}>Cancel</Button>
			<Button data-autofocus onclick={() => (dialogOpen = false)}>Move</Button>
		</div>
	</Dialog>
	<Sheet title="Inspector" bind:open={sheetOpen}>
		<p class="lv-ds-snippet" style="margin: 0 0 12px">
			Properties sit on the surface. No second card inside.
		</p>
		<Button data-autofocus variant="secondary" onclick={() => (sheetOpen = false)}>Done</Button>
	</Sheet>
</div>
