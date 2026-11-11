<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		LINK_KINDS,
		graphQuery,
		type BrainNode,
		type BrainVault,
		type GraphRequest,
		type LinkKind
	} from '#lib/brain/brain-api.js';
	import { BrainGraphViewModel } from '#lib/brain/brain-graph-view-model.svelte.js';
	import { brainSearch, readBrainURL, type BrainURLState } from '#lib/brain/brain-url.js';
	import { loadPrefs, savePrefs } from '#lib/brain/brain-prefs.js';
	import {
		colourKey,
		defaultFilters,
		isHub,
		visibleGraph,
		type ColourBy,
		type GraphFilters,
		type VisibleGraph
	} from '#lib/brain/graph-model.js';
	import { categoryColour, readGraphTheme, type GraphTheme } from '#lib/brain/graph-theme.js';
	import { isArrowKey, neighbourTowards } from '#lib/brain/neighbour-step.js';
	import { create2DRenderer } from '#lib/brain/render-2d.js';
	import type { GraphRenderer } from '#lib/brain/renderer.js';
	import { GraphSelection } from '#lib/brain/selection.svelte.js';
	import BrainFilterPanel from '#lib/components/brain/BrainFilterPanel.svelte';
	import BrainListView from '#lib/components/brain/BrainListView.svelte';
	import BrainToolbar from '#lib/components/brain/BrainToolbar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { THEME_ATTRIBUTE } from '#lib/theme/themes.js';

	const vm = new BrainGraphViewModel();
	const selection = new GraphSelection();
	const wide = new MediaQuery('min-width: 52rem');

	const prefs = loadPrefs();
	let filters = $state<GraphFilters>(prefs.filters);
	let panelOpen = $state(prefs.panelOpen && wide.current);
	let listOpen = $state(false);
	/** Sticky: once similar edges are asked for, later refetches keep them so the toggle stays in place. */
	let needSimilar = $state(prefs.filters.links.similar);
	/** Every vault seen in a response, in the order first seen. A narrowed response lists fewer. */
	let knownVaults = $state<BrainVault[]>([]);
	let theme = $state.raw<GraphTheme>(readGraphTheme());
	let renderer = $state.raw<GraphRenderer | null>(null);
	let host = $state<HTMLDivElement | null>(null);
	let pageEl = $state<HTMLDivElement | null>(null);
	let searchInput = $state<HTMLInputElement | null>(null);
	let listView = $state<ReturnType<typeof BrainListView> | null>(null);

	// ── URL state and the request it implies ─────────────────────────
	const url = $derived(readBrainURL(page.url.searchParams));
	const request = $derived<GraphRequest>({
		vaults: url.vaults,
		focus: url.focus,
		depth: url.depth,
		similar: needSimilar
	});
	const requestKey = $derived(graphQuery(request));

	function navigate(change: Partial<BrainURLState>): void {
		const search = brainSearch(page.url.searchParams, change);
		// `reset: false` keeps both scroll and focus where they are (Kit 3 folds
		// the old keepFocus/noScroll into it).
		void goto(search ? resolve(`brain?${search}`) : resolve('brain'), { reset: false });
	}

	let started = false;
	$effect(() => {
		void requestKey;
		// Untracked: `load` reads `vm.state` before its first await, and this
		// effect must re-run for a new request only, never for the response.
		untrack(() => {
			if (!started) {
				started = true;
				void vm.load(request);
			} else {
				vm.schedule(request);
			}
		});
	});

	// ── Graph and derivations ────────────────────────────────────────
	const graph = $derived(vm.state.status === 'loaded' ? vm.state.graph : null);

	$effect(() => {
		if (!graph) return;
		const seen = untrack(() => knownVaults);
		const fresh = graph.vaults.filter((v) => !seen.some((k) => k.id === v.id));
		if (fresh.length > 0) knownVaults = [...seen, ...fresh];
	});

	const vaultNames = $derived(new Map(knownVaults.map((v) => [v.id, v.name])));
	const activeVaults = $derived(new Set(url.vaults ?? knownVaults.map((v) => v.id)));

	const visible = $derived.by<VisibleGraph | null>(() => {
		if (!graph) return null;
		return visibleGraph(graph, { ...filters, vaults: url.vaults ? new Set(url.vaults) : null });
	});

	/** Category keys sorted, so a key keeps its colour however the points are ordered. */
	const colourOrder = $derived.by(() => {
		if (!visible) return [];
		const v = visible;
		const keys = v.nodes.map((n) => colourKey(n, filters.colourBy, v.index));
		return [...new Set(keys)].sort();
	});

	const colourOf = $derived.by(() => {
		const v = visible;
		const by = filters.colourBy;
		const t = theme;
		const order = colourOrder;
		return (n: BrainNode) => (v ? categoryColour(t, colourKey(n, by, v.index), order) : t.dim);
	});

	const items = $derived(
		(visible?.nodes ?? [])
			.filter((n) => !isHub(n))
			.sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label))
	);
	const linkCount = $derived(visible?.edges.length ?? 0);
	const isEmpty = $derived(graph !== null && !graph.nodes.some((n) => !isHub(n)));
	const allHidden = $derived(!isEmpty && visible !== null && visible.nodes.length === 0);

	const filterCount = $derived.by(() => {
		const base = defaultFilters();
		let n = LINK_KINDS.filter((k) => filters.links[k] !== base.links[k]).length;
		if (filters.showOrphans !== base.showOrphans) n++;
		if (url.vaults) n++;
		return n;
	});

	// ── Renderer: prune, then data, then highlight ───────────────────
	let shownTheme: GraphTheme | null = null;
	let shownGraph: VisibleGraph | null = null;
	let shownColour: ((n: BrainNode) => string) | null = null;

	$effect(() => {
		const r = renderer;
		const v = visible;
		const t = theme;
		const c = colourOf;
		if (!r || !v) return;
		untrack(() => selection.prune(new Set(v.index.byID.keys())));
		if (t !== shownTheme) {
			r.setTheme(t);
			shownTheme = t;
		}
		if (v !== shownGraph || c !== shownColour) {
			r.setData(v, c);
			shownGraph = v;
			shownColour = c;
		}
		r.setHighlight(selection.highlight(v.index));
	});

	onMount(() => {
		if (!host) return;
		const created = create2DRenderer(host, theme, {
			onNodeClick: (id, additive) => selection.click(id, additive),
			onNodeOpen: (id) => {
				if (!selection.selected.includes(id)) selection.selectGroup([id], false);
			},
			onBackgroundClick: () => selection.clear(),
			onHover: (id) => selection.setHover(id)
		});
		shownTheme = theme;
		renderer = created;

		// Light/dark and the accent variant both restyle <html>; the canvas
		// cannot follow CSS on its own, so hand it a fresh snapshot.
		const observer = new MutationObserver(() => (theme = readGraphTheme()));
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['class', THEME_ATTRIBUTE]
		});

		window.addEventListener('resize', fitHeight);
		fitHeight();
		// A web font landing can change the header's height.
		void document.fonts?.ready.then(fitHeight);

		return () => {
			window.removeEventListener('resize', fitHeight);
			observer.disconnect();
			vm.dispose();
			renderer = null;
			created.destroy();
		};
	});

	/**
	 * The page fills the window below the shell's header and stops at <main>'s
	 * bottom padding, which on phones is what clears the dock. Measured, not
	 * computed from fixed numbers: the header's height varies, and the shell
	 * row is as tall as the sidebar, so filling <main> would run off screen.
	 * `offsetTop` ignores the route's fly-in transform.
	 */
	function fitHeight(): void {
		if (!pageEl) return;
		let top = 0;
		for (let el: HTMLElement | null = pageEl; el; el = el.offsetParent as HTMLElement | null) {
			top += el.offsetTop;
		}
		const main = pageEl.closest('main');
		const bottom = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
		pageEl.style.setProperty(
			'--brain-height',
			`${Math.max(0, window.innerHeight - top - bottom)}px`
		);
	}

	// ── Prefs and notices ────────────────────────────────────────────
	$effect(() => savePrefs({ filters, panelOpen }));

	$effect(() => {
		if (vm.rateLimited && vm.state.status === 'loaded') {
			untrack(() =>
				toast.warning('Too many refreshes. Showing the graph you already have.', {
					id: 'brain-rate-limited'
				})
			);
		}
	});

	$effect(() => {
		const message = vm.refreshError;
		if (message) {
			untrack(() =>
				toast.error('Could not refresh the graph.', { id: 'brain-refresh', description: message })
			);
		}
	});

	// ── Controls ─────────────────────────────────────────────────────
	function setLink(kind: LinkKind, on: boolean): void {
		filters.links[kind] = on;
		if (kind === 'similar' && on && !needSimilar) needSimilar = true;
	}

	function toggleVault(id: string): void {
		const all = knownVaults.map((v) => v.id);
		const wasOn = activeVaults.has(id);
		if (wasOn && activeVaults.size === 1) return;
		const next = all.filter((v) => (v === id ? !wasOn : activeVaults.has(v)));
		navigate({ vaults: next.length === all.length ? null : next });
	}

	function resetFilters(): void {
		const base = defaultFilters();
		filters.links = base.links;
		filters.showOrphans = base.showOrphans;
		filters.colourBy = base.colourBy;
		if (url.vaults) navigate({ vaults: null });
	}

	function pick(id: string): void {
		selection.selectGroup([id], false);
		renderer?.centreOn(id);
	}

	function vaultName(id: string | undefined): string | null {
		return id ? (vaultNames.get(id) ?? null) : null;
	}

	function vaultColour(id: string): string {
		return categoryColour(theme, id, colourOrder);
	}

	function edgeCount(id: string): number {
		return visible?.index.edgesOf.get(id)?.length ?? 0;
	}

	function isTyping(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		return (
			target.isContentEditable ||
			target.tagName === 'INPUT' ||
			target.tagName === 'TEXTAREA' ||
			target.tagName === 'SELECT'
		);
	}

	/** Capture phase, so an open sheet is still open when Escape is looked at. */
	function onKeydown(event: KeyboardEvent): void {
		if (panelOpen || event.metaKey || event.ctrlKey || event.altKey) return;
		if (isTyping(event.target)) return;
		if (event.key === 'Escape') {
			if (selection.selected.length > 0) selection.clear();
			else if (listOpen) listOpen = false;
			else return;
			event.preventDefault();
		} else if (event.key === '/') {
			if (!searchInput) return;
			event.preventDefault();
			searchInput.focus();
		} else if (isArrowKey(event.key) && selection.selected.length === 1 && visible) {
			const next = neighbourTowards(visible.index, selection.selected[0], event.key, (id) => {
				const pos = visible?.index.byID.get(id)?.pos;
				return pos ? { x: pos.x, y: pos.y } : null;
			});
			if (!next) return;
			event.preventDefault();
			selection.selectGroup([next], false);
		}
	}

	function skipToList(event: MouseEvent): void {
		event.preventDefault();
		listView?.focusFirst();
	}
</script>

<svelte:window onkeydowncapture={onKeydown} />

<div class="brain-page" bind:this={pageEl}>
	{#if graph && !isEmpty}
		<a href="#brain-list" class="skip-link" onclick={skipToList}>Skip to list</a>
	{/if}

	<div class="brain-canvas" bind:this={host} data-testid="brain-canvas"></div>

	{#if vm.refreshing}
		<div class="progress" role="progressbar" aria-label="Refreshing the graph"></div>
	{/if}

	{#if graph && !isEmpty}
		<div class="toolbar-slot">
			<BrainToolbar
				nodes={visible?.nodes ?? []}
				notes={items.length}
				links={linkCount}
				view={url.view}
				{filterCount}
				{panelOpen}
				{listOpen}
				focused={url.focus !== null}
				{vaultName}
				onView={(view) => navigate({ view })}
				onFilters={() => (panelOpen = true)}
				onList={() => (listOpen = !listOpen)}
				onFullGraph={() => navigate({ focus: null })}
				onPick={pick}
				bind:searchInput
			/>
		</div>

		<BrainListView
			bind:this={listView}
			{items}
			selected={selection.selected}
			open={listOpen}
			{vaultName}
			linkCount={edgeCount}
			onActivate={(id, additive) => selection.click(id, additive)}
			onClose={() => (listOpen = false)}
		/>

		{#if allHidden}
			<div class="state">
				<div class="state-card">
					<p class="state-title">Nothing matches these filters</p>
					<p class="state-body">Every note on the graph is hidden by a filter.</p>
					<Button variant="outline" size="sm" onclick={resetFilters}>Reset filters</Button>
				</div>
			</div>
		{/if}
	{/if}

	{#if vm.state.status === 'loading'}
		<div class="state" aria-live="polite">
			<p class="state-body">Mapping your notes…</p>
		</div>
	{:else if vm.state.status === 'failed'}
		<div class="state">
			<div class="state-card" role="alert">
				<p class="state-title">The graph did not load</p>
				<p class="state-body">{vm.state.message}</p>
				<Button size="sm" onclick={() => void vm.load(request)}>Retry</Button>
			</div>
		</div>
	{:else if vm.state.status === 'missing-focus'}
		<div class="state">
			<div class="state-card">
				<p class="state-title">That note is no longer in your graph</p>
				<p class="state-body">It may have been deleted or moved to a vault you cannot see.</p>
				<Button size="sm" onclick={() => navigate({ focus: null })}>Show full graph</Button>
			</div>
		</div>
	{:else if isEmpty}
		<div class="state">
			<div class="state-card">
				<p class="state-title">Nothing to map yet</p>
				<p class="state-body">
					Capture a note or a memory and it shows up here, joined to everything it mentions.
				</p>
				<Button size="sm" href={resolve('home')}>Capture something</Button>
			</div>
		</div>
	{/if}
</div>

<BrainFilterPanel
	bind:open={panelOpen}
	side={wide.current ? 'right' : 'bottom'}
	{filters}
	vaults={knownVaults}
	{activeVaults}
	vaultColour={filters.colourBy === 'vault' ? vaultColour : null}
	focused={url.focus !== null}
	depth={url.depth}
	onLink={setLink}
	onVault={toggleVault}
	onColourBy={(by: ColourBy) => (filters.colourBy = by)}
	onOrphans={(on) => (filters.showOrphans = on)}
	onDepth={(depth) => navigate({ depth })}
	onReset={resetFilters}
/>

<style>
	/* Height set by fitHeight(); the fallback is close enough for the first frame. */
	.brain-page {
		position: relative;
		height: var(--brain-height, calc(100dvh - 8rem));
		min-height: 24rem;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) + 6px);
		background: var(--lv-background-base);
	}
	.brain-canvas {
		position: absolute;
		inset: 0;
	}

	.toolbar-slot {
		position: absolute;
		top: 0.75rem;
		left: 0.75rem;
		right: 0.75rem;
		z-index: 20;
	}
	@media (min-width: 52rem) {
		.toolbar-slot {
			right: auto;
			max-width: calc(100% - 1.5rem);
		}
	}

	.skip-link {
		position: absolute;
		top: 0.75rem;
		left: 0.75rem;
		z-index: 40;
		padding: 0.375rem 0.75rem;
		border-radius: calc(var(--radius) - 2px);
		background: var(--primary);
		color: var(--primary-foreground);
		font-size: 0.875rem;
		font-weight: 500;
		transform: translateY(calc(-100% - 1rem));
	}
	.skip-link:focus-visible {
		transform: none;
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.progress {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		z-index: 25;
		height: 2px;
		overflow: hidden;
		background: color-mix(in oklab, var(--primary) 20%, transparent);
	}
	.progress::after {
		content: '';
		position: absolute;
		inset: 0;
		width: 35%;
		background: var(--primary);
		animation: brain-progress 1.1s ease-in-out infinite;
	}
	@keyframes brain-progress {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(300%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.progress::after {
			width: 100%;
			animation: none;
			opacity: 0.6;
		}
	}

	.state {
		position: absolute;
		inset: 0;
		z-index: 10;
		display: grid;
		place-items: center;
		padding: 1.5rem;
		pointer-events: none;
	}
	.state-card {
		display: flex;
		max-width: 24rem;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		padding: 2rem 1.75rem;
		border: 1px dashed color-mix(in oklab, var(--border) 100%, transparent);
		border-radius: 1rem;
		background: color-mix(in oklab, var(--lv-background-base) 88%, transparent);
		text-align: center;
		pointer-events: auto;
	}
	.state-title {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		color: var(--foreground);
	}
	.state-body {
		margin: 0;
		font-size: 0.875rem;
		color: var(--muted-foreground);
	}
</style>
