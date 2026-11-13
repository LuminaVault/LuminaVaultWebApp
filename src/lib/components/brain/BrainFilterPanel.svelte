<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { LINK_KINDS, LINK_LABELS, type BrainVault, type LinkKind } from '#lib/brain/brain-api.js';
	import { MAX_DEPTH, MIN_DEPTH } from '#lib/brain/brain-url.js';
	import type { ColourBy, GraphFilters } from '#lib/brain/graph-model.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';

	type Props = {
		open: boolean;
		/** Right side on desktop, a bottom sheet under 52rem. */
		side: 'right' | 'bottom';
		filters: GraphFilters;
		vaults: BrainVault[];
		/** The vaults switched on (ids upper-cased); every vault when none is narrowed. */
		activeVaults: Set<string>;
		/** The canvas colour of a vault, when points are coloured by vault. */
		vaultColour: ((id: string) => string) | null;
		/** What each colour means, when points are coloured by Space, author or type. */
		legend: { keys: { key: string; label: string; colour: string }[]; more: number } | null;
		/** A focused graph comes without author links (unless it is focused on an author). */
		noAuthors: boolean;
		/** Similar is on and the server found none. */
		noSimilar: boolean;
		/** Show the depth stepper: a focused graph other than an author's. */
		focused: boolean;
		depth: number;
		onLink: (kind: LinkKind, on: boolean) => void;
		onVault: (id: string) => void;
		onColourBy: (by: ColourBy) => void;
		onOrphans: (on: boolean) => void;
		onDepth: (depth: number) => void;
		onReset: () => void;
	};

	let {
		open = $bindable(false),
		side,
		filters,
		vaults,
		activeVaults,
		vaultColour,
		legend,
		noAuthors,
		noSimilar,
		focused,
		depth,
		onLink,
		onVault,
		onColourBy,
		onOrphans,
		onDepth,
		onReset
	}: Props = $props();

	const COLOUR_BY: { value: ColourBy; label: string }[] = [
		{ value: 'vault', label: 'Vault' },
		{ value: 'space', label: 'Space' },
		{ value: 'author', label: 'Author' },
		{ value: 'kind', label: 'Type' }
	];
</script>

<Sheet.Root bind:open>
	<Sheet.Content
		{side}
		data-brain-filters
		class={side === 'bottom'
			? 'max-h-[85dvh] gap-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
			: 'w-[22rem] gap-0 sm:max-w-[22rem]'}
	>
		<Sheet.Header class="border-b border-border px-5 pt-5 pb-4">
			<Sheet.Title>Filters</Sheet.Title>
		</Sheet.Header>

		<div class="panel-body">
			<section aria-labelledby="brain-filter-links">
				<h3 id="brain-filter-links" class="lv-kicker">Connections</h3>
				<ul class="rows">
					{#each LINK_KINDS as kind (kind)}
						{@const off = kind === 'author' && noAuthors}
						<li class="row" class:off>
							<label for="brain-link-{kind}" class="row-label">
								<span class="dot" style:background="var(--lv-graph-link-{kind})" aria-hidden="true"
								></span>
								{LINK_LABELS[kind]}
							</label>
							<Switch
								id="brain-link-{kind}"
								checked={filters.links[kind] && !off}
								disabled={off}
								aria-describedby={off ? 'brain-no-authors' : undefined}
								onCheckedChange={(on) => onLink(kind, on)}
							/>
						</li>
						{#if off}
							<li id="brain-no-authors" class="row-note">Not shown in a focused graph</li>
						{:else if kind === 'similar' && noSimilar}
							<li class="row-note" role="status">No similar notes found.</li>
						{/if}
					{/each}
				</ul>
			</section>

			{#if vaults.length > 0}
				<section aria-labelledby="brain-filter-vaults">
					<h3 id="brain-filter-vaults" class="lv-kicker">Vaults</h3>
					<div class="chips">
						{#each vaults as vault (vault.id)}
							{@const on = activeVaults.has(vault.id.toUpperCase())}
							{@const last = on && activeVaults.size === 1}
							<button
								type="button"
								class="chip"
								aria-pressed={on}
								disabled={last}
								title={last ? 'At least one vault stays on' : undefined}
								onclick={() => onVault(vault.id)}
							>
								{#if vaultColour}
									<span class="dot" style:background={vaultColour(vault.id)} aria-hidden="true"
									></span>
								{/if}
								{vault.name}
							</button>
						{/each}
					</div>
				</section>
			{/if}

			<fieldset>
				<legend class="lv-kicker">Colour by</legend>
				<div class="chips">
					{#each COLOUR_BY as option (option.value)}
						{@const off = option.value === 'author' && noAuthors}
						<label class="radio" title={off ? 'Not shown in a focused graph' : undefined}>
							<input
								type="radio"
								name="brain-colour-by"
								value={option.value}
								checked={filters.colourBy === option.value}
								disabled={off}
								aria-describedby={off ? 'brain-no-authors' : undefined}
								onchange={() => onColourBy(option.value)}
							/>
							<span class="chip">{option.label}</span>
						</label>
					{/each}
				</div>
				{#if legend && legend.keys.length > 0}
					<ul class="legend" aria-label="Colour key">
						{#each legend.keys as entry (entry.key)}
							<li>
								<span class="dot" style:background={entry.colour} aria-hidden="true"></span>
								<span class="legend-label" title={entry.label}>{entry.label}</span>
							</li>
						{/each}
						{#if legend.more > 0}
							<li class="legend-more">and {legend.more} more</li>
						{/if}
					</ul>
				{/if}
			</fieldset>

			<section aria-labelledby="brain-filter-display">
				<h3 id="brain-filter-display" class="lv-kicker">Display</h3>
				<div class="row">
					<label for="brain-orphans" class="row-label">Show unlinked notes</label>
					<Switch
						id="brain-orphans"
						checked={filters.showOrphans}
						onCheckedChange={(on) => onOrphans(on)}
					/>
				</div>

				{#if focused}
					<div class="row">
						<span class="row-label" id="brain-depth-label">Steps from the note</span>
						<div class="stepper" role="group" aria-labelledby="brain-depth-label">
							<Button
								variant="outline"
								size="icon-sm"
								aria-label="Fewer steps"
								disabled={depth <= MIN_DEPTH}
								onclick={() => onDepth(depth - 1)}><Minus aria-hidden="true" /></Button
							>
							<output class="depth" aria-live="polite">{depth}</output>
							<Button
								variant="outline"
								size="icon-sm"
								aria-label="More steps"
								disabled={depth >= MAX_DEPTH}
								onclick={() => onDepth(depth + 1)}><Plus aria-hidden="true" /></Button
							>
						</div>
					</div>
				{/if}
			</section>

			<div class="reset">
				<Button variant="outline" size="sm" onclick={onReset}>Reset filters</Button>
			</div>
		</div>
	</Sheet.Content>
</Sheet.Root>

<style>
	/*
	 * The shared sheet blurs what is behind it. Filters change the graph at
	 * once, so this one leaves the graph readable: a light scrim, no blur.
	 */
	:global([data-slot='sheet-overlay']:has(~ [data-brain-filters])) {
		background: color-mix(in oklab, var(--lv-background-base) 18%, transparent);
		backdrop-filter: none;
	}

	.panel-body {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 1.5rem;
		min-height: 0;
		overflow-y: auto;
		padding: 1.25rem;
	}
	/* A full-width bottom sheet on a tablet: keep each switch within reach of its label. */
	.panel-body > * {
		width: 100%;
		max-width: 30rem;
	}
	section,
	fieldset {
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 0.625rem;
		padding: 0;
	}
	h3 {
		margin: 0;
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		min-height: 2.25rem;
	}
	.row-label {
		display: inline-flex;
		align-items: center;
		gap: 0.625rem;
		font-size: 0.875rem;
		color: var(--foreground);
		cursor: pointer;
	}
	.dot {
		width: 0.625rem;
		height: 0.625rem;
		flex: none;
		border-radius: 999px;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.25rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		font-size: 0.75rem;
		color: var(--muted-foreground);
		cursor: pointer;
		outline: none;
		transition:
			border-color 150ms ease,
			background-color 150ms ease,
			color 150ms ease;
	}
	.chip:hover {
		border-color: color-mix(in oklab, var(--primary) 40%, transparent);
	}
	button.chip[aria-pressed='true'],
	.radio input:checked + .chip {
		border-color: var(--primary);
		background: color-mix(in oklab, var(--primary) 10%, transparent);
		color: var(--primary);
	}
	button.chip:disabled,
	.radio input:disabled + .chip {
		cursor: not-allowed;
	}
	.radio input:disabled + .chip,
	.row.off .row-label {
		opacity: 0.5;
	}
	.row-note {
		margin-top: -0.375rem;
		padding-bottom: 0.25rem;
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}

	.legend {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.375rem 0.75rem;
		margin: 0.25rem 0 0;
		padding: 0;
		list-style: none;
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}
	.legend li {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 0.5rem;
	}
	/* On the text itself: a flex row's bare text cannot take an ellipsis. */
	.legend-label {
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.legend-more {
		grid-column: 1 / -1;
	}
	button.chip:focus-visible,
	.radio input:focus-visible + .chip {
		/* Transparent: forced-colors mode drops the shadow and paints this ring instead. */
		outline: 2px solid transparent;
		outline-offset: 2px;
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--ring) 60%, transparent);
	}
	/* Holds the hidden input, so focusing it scrolls the panel to its chip, not to the sheet's corner. */
	.radio {
		position: relative;
	}
	.radio input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}

	.reset {
		padding-top: 1rem;
		border-top: 1px solid var(--border);
	}

	.stepper {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
	.depth {
		min-width: 1.25rem;
		font-size: 0.875rem;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}

	@media (prefers-reduced-motion: reduce) {
		.chip {
			transition: none;
		}
	}
</style>
