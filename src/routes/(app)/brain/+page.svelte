<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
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
	import { isArrowKey, neighbourTowards, positionSource } from '#lib/brain/neighbour-step.js';
	import { NodeDetail } from '#lib/brain/node-detail.svelte.js';
	import { ReasoningViewModel } from '#lib/brain/reasoning-view-model.svelte.js';
	import { create2DRenderer } from '#lib/brain/render-2d.js';
	import type { GraphRenderer } from '#lib/brain/renderer.js';
	import { GraphSelection } from '#lib/brain/selection.svelte.js';
	import {
		runTrayAction,
		trayActions,
		withReasoning,
		type TrayActionID
	} from '#lib/brain/tray-actions.js';
	import BrainFilterPanel from '#lib/components/brain/BrainFilterPanel.svelte';
	import BrainListView from '#lib/components/brain/BrainListView.svelte';
	import BrainNodeSheet from '#lib/components/brain/BrainNodeSheet.svelte';
	import BrainReasoningPanel from '#lib/components/brain/BrainReasoningPanel.svelte';
	import BrainSelectionTray from '#lib/components/brain/BrainSelectionTray.svelte';
	import BrainToolbar from '#lib/components/brain/BrainToolbar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { THEME_ATTRIBUTE } from '#lib/theme/themes.js';

	const vm = new BrainGraphViewModel();
	const selection = new GraphSelection();
	const reasoning = new ReasoningViewModel();
	const detail = new NodeDetail();
	const wide = new MediaQuery('min-width: 52rem');
	/** Wide enough to dock the reasoning panel beside the canvas without crushing it. */
	const roomy = new MediaQuery('min-width: 72rem');

	const prefs = loadPrefs();
	let filters = $state<GraphFilters>(prefs.filters);
	let panelOpen = $state(prefs.panelOpen && wide.current);
	let listOpen = $state(false);
	/** Sticky: once similar edges are asked for, later refetches keep them so the toggle stays in place. */
	let needSimilar = $state(prefs.filters.links.similar);
	/** The vaults of the first unfiltered response: every vault the user can see. */
	let fullVaults = $state<BrainVault[] | null>(null);
	/** Until an unfiltered response arrives (a `?vaults=` deep link), every vault seen so far. */
	let seenVaults = $state<BrainVault[]>([]);
	let theme = $state.raw<GraphTheme>(readGraphTheme());
	let renderer = $state.raw<GraphRenderer | null>(null);
	let host = $state<HTMLDivElement | null>(null);
	let pageEl = $state<HTMLDivElement | null>(null);
	let searchInput = $state<HTMLInputElement | null>(null);
	let listButton = $state<HTMLElement | null>(null);
	let toolbarSlot = $state<HTMLDivElement | null>(null);
	let listView = $state<ReturnType<typeof BrainListView> | null>(null);
	let reasoningOpen = $state(false);
	let fullGraphButton = $state<HTMLElement | null>(null);
	let reasoningPanel = $state<ReturnType<typeof BrainReasoningPanel> | null>(null);

	// ── URL state and the request it implies ─────────────────────────
	const url = $derived(readBrainURL(page.url.searchParams));
	const request = $derived<GraphRequest>({
		vaults: url.vaults,
		focus: url.focus,
		depth: url.depth,
		similar: needSimilar
	});
	const requestKey = $derived(graphQuery(request));

	/**
	 * `reset: false` keeps both scroll and focus where they are (Kit 3 folds the
	 * old keepFocus/noScroll into it). The view and the vault set replace the
	 * history entry, so Back does not step through every toggle; a focus or a
	 * depth is a place worth going back to, so it pushes.
	 */
	function navigate(change: Partial<BrainURLState>): void {
		const search = brainSearch(page.url.searchParams, change);
		const replace = !('focus' in change) && !('depth' in change);
		void goto(search ? resolve(`brain?${search}`) : resolve('brain'), { reset: false, replace });
	}

	let started = false;
	$effect(() => {
		const key = requestKey;
		// Untracked: `load` reads `vm.state` before its first await, and this
		// effect must re-run for a new request only, never for the response.
		untrack(() => {
			if (!started) {
				started = true;
				void vm.load(request);
				return;
			}
			// Back to what is already on screen (a chip off and on inside the
			// debounce, or Similar given up after a failure): nothing to fetch.
			if (!vm.refreshing && vm.loaded && graphQuery(vm.loaded) === key) {
				vm.cancel();
				return;
			}
			vm.schedule(request);
		});
	});

	// ── Graph and derivations ────────────────────────────────────────
	const graph = $derived(vm.state.status === 'loaded' ? vm.state.graph : null);

	$effect(() => {
		if (!graph) return;
		const unfiltered = vm.loaded !== null && vm.loaded.vaults === null;
		untrack(() => {
			if (fullVaults) return;
			if (unfiltered) {
				fullVaults = graph.vaults;
				return;
			}
			const fresh = graph.vaults.filter((v) => !seenVaults.some((k) => k.id === v.id));
			if (fresh.length > 0) seenVaults = [...seenVaults, ...fresh];
		});
	});

	/** Sorted by name, so chips and vault colours do not depend on what loaded first. */
	const knownVaults = $derived(
		[...(fullVaults ?? seenVaults)].sort((a, b) => a.name.localeCompare(b.name))
	);
	const vaultOrder = $derived(knownVaults.map((v) => v.id));
	const vaultNames = $derived(new Map(knownVaults.map((v) => [v.id, v.name])));
	/** A string, so a `?view=` change (a new `url` object) does not rebuild the graph. */
	const vaultKey = $derived(url.vaults?.join(',') ?? '');
	const activeVaults = $derived(new Set(vaultKey ? vaultKey.split(',') : vaultOrder));

	const visible = $derived.by<VisibleGraph | null>(() => {
		if (!graph) return null;
		const vaults = vaultKey ? new Set(vaultKey.split(',')) : null;
		return visibleGraph(graph, { ...filters, vaults });
	});

	/**
	 * Vaults take swatches by their place in the known-vault list, so a vault
	 * keeps its colour when another is filtered out and matches its chip. Other
	 * keys are sorted, so a key keeps its colour however the points are ordered.
	 */
	const colourOrder = $derived.by(() => {
		if (filters.colourBy === 'vault') return vaultOrder;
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
	/** In the order picked; a point a filter hides drops out at once. */
	const selectedNodes = $derived.by(() => {
		const byID = visible?.index.byID;
		return byID ? selection.selected.flatMap((id) => byID.get(id) ?? []) : [];
	});
	const actions = $derived(trayActions(selectedNodes, visible?.index ?? null));
	const isEmpty = $derived(graph !== null && !graph.nodes.some((n) => !isHub(n)));
	const allHidden = $derived(!isEmpty && visible !== null && visible.nodes.length === 0);

	/** Said through one live region that never leaves the page, so changes are announced. */
	const statusText = $derived.by(() => {
		if (vm.state.status === 'loading') return 'Mapping your notes…';
		if (vm.state.status === 'missing-focus') return 'That is no longer in your graph';
		if (vm.state.status === 'failed') return '';
		if (isEmpty) return 'Nothing to map yet';
		if (allHidden) return 'No notes match these filters';
		if (vm.refreshing) return 'Refreshing the graph';
		if (selectedNodes.length > 0) return `${selectedNodes.length} selected`;
		return '';
	});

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
		// Memories a reasoning answer names light up too, while the panel is open.
		const named = reasoningOpen ? reasoning.highlightedMemoryIDs : [];
		r.setHighlight(withReasoning(selection.highlight(v.index), named, v.index));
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

		// Anything that moves or resizes the shell around the page (a banner, a
		// web font landing, the window) changes these boxes.
		const sizer = new ResizeObserver(() => fitHeight());
		const main = host.closest('main');
		if (main) {
			sizer.observe(main);
			if (main.parentElement) sizer.observe(main.parentElement);
		}
		window.addEventListener('resize', fitHeight);
		fitHeight();

		return () => {
			window.removeEventListener('resize', fitHeight);
			sizer.disconnect();
			observer.disconnect();
			vm.dispose();
			reasoning.dispose();
			detail.dispose();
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

	/** The list starts below the toolbar, which wraps to two rows on narrower desktops. */
	$effect(() => {
		const slot = toolbarSlot;
		const el = pageEl;
		if (!slot || !el) return;
		const sync = () =>
			el.style.setProperty('--brain-toolbar-bottom', `${slot.offsetTop + slot.offsetHeight + 8}px`);
		const watch = new ResizeObserver(sync);
		watch.observe(slot);
		sync();
		return () => watch.disconnect();
	});

	/** The focus is gone: put keyboard focus on the way back, not on <body>. */
	$effect(() => {
		if (vm.state.status === 'missing-focus') fullGraphButton?.focus();
	});

	// ── Prefs and notices ────────────────────────────────────────────
	$effect(() => savePrefs({ filters, panelOpen }));

	/**
	 * One notice per failed refetch over a shown graph. When the request that
	 * failed was the one asking for similar edges, the switch goes back off
	 * (the graph on screen has none) and that is what the notice says; turning
	 * it off matches the graph on screen, so it asks the server for nothing.
	 */
	$effect(() => {
		const limited = vm.rateLimited;
		const error = vm.refreshError;
		const settled = !vm.refreshing && vm.state.status === 'loaded';
		const loaded = vm.loaded;
		if (!settled || (!limited && !error)) return;
		untrack(() => {
			if (needSimilar && loaded && !loaded.similar) {
				needSimilar = false;
				filters.links.similar = false;
				toast.error('Could not load similar notes. Try again in a minute.', {
					id: 'brain-similar'
				});
			} else if (limited) {
				toast.warning('Too many refreshes. Showing the graph you already have.', {
					id: 'brain-rate-limited'
				});
			} else {
				toast.error('Could not refresh the graph.', {
					id: 'brain-refresh',
					description: error ?? undefined
				});
			}
		});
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

	function pick(id: string, additive: boolean): void {
		selection.selectGroup([id], additive);
		renderer?.centreOn(id);
	}

	// ── Tray, reasoning panel and detail sheet ───────────────────────
	/** Nothing in a tray action asks for the graph except Focus, through the URL. */
	function onTrayAction(id: TrayActionID): void {
		if (!visible) return;
		runTrayAction(id, selectedNodes, {
			index: visible.index,
			activeVaultID: session.activeVaultId,
			select: (ids) => selection.selectGroup(ids, false),
			focus: (focus) => navigate({ focus, depth: 1 }),
			open: (node) => void detail.show(node),
			explain: (from, to) => {
				// A fresh question: the answer to an earlier one no longer applies.
				reasoning.result = null;
				showReasoning();
				const [a, b] = selectedNodes;
				void reasoning.explainNodes(from, to, `${a.label} and ${b.label}`);
			},
			ask: (query, send) => {
				reasoning.query = query;
				showReasoning();
				if (send) void reasoning.reason();
			}
		});
	}

	/** The reasoning panel and the filter panel never share the screen. */
	function showReasoning(): void {
		panelOpen = false;
		if (reasoningOpen) void tick().then(() => reasoningPanel?.focusQuestion());
		reasoningOpen = true;
	}

	function showFilters(): void {
		reasoningOpen = false;
		panelOpen = true;
	}

	/** The tray left with focus inside it: the list's first row if it is open, else List. */
	async function afterTray(): Promise<void> {
		await tick();
		if (listOpen) listView?.focusFirst();
		else listButton?.focus();
	}

	function spaceName(node: BrainNode | null): string | null {
		if (!node?.spaceID) return null;
		const id = `space:${node.spaceID}`;
		return graph?.nodes.find((n) => n.id === id)?.label ?? null;
	}

	function vaultName(id: string | undefined): string | null {
		return id ? (vaultNames.get(id) ?? null) : null;
	}

	function vaultColour(id: string): string {
		return categoryColour(theme, id, vaultOrder);
	}

	function focusInList(): boolean {
		const list = document.getElementById('brain-list');
		return list !== null && list.contains(document.activeElement);
	}

	/** Focus goes back to the List button, so it is never stranded on <body>. */
	function closeList(): void {
		const hadFocus = focusInList();
		listOpen = false;
		if (hadFocus) listButton?.focus();
	}

	function toggleList(): void {
		if (listOpen) closeList();
		else listOpen = true;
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

	/** Keys meant for this page: focus is on it, or nowhere in particular. */
	function onPage(target: EventTarget | null): boolean {
		return target === document.body || (target instanceof Node && !!pageEl?.contains(target));
	}

	/** Capture phase, so an open sheet is still open when Escape is looked at. */
	function onKeydown(event: KeyboardEvent): void {
		if (panelOpen || detail.open || event.metaKey || event.ctrlKey || event.altKey) return;
		if (!onPage(event.target) || isTyping(event.target)) return;
		// The docked reasoning panel handles its own keys.
		if (event.target instanceof Element && event.target.closest('[data-brain-reasoning]')) return;
		if (event.key === 'Escape') {
			if (selection.selected.length > 0) {
				const inTray = event.target instanceof Element && event.target.closest('[data-brain-tray]');
				selection.clear();
				if (inTray) void afterTray();
			} else if (listOpen || focusInList()) closeList();
			else return;
			event.preventDefault();
		} else if (event.key === '/') {
			if (!searchInput) return;
			event.preventDefault();
			searchInput.focus();
		} else if (isArrowKey(event.key) && selection.selected.length === 1 && visible) {
			const next = neighbourTowards(
				visible.index,
				selection.selected[0],
				event.key,
				positionSource(renderer, visible.index)
			);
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
	<div class="brain-stage">
		{#if graph && !isEmpty}
			<a href="#brain-list" class="skip-link" onclick={skipToList}>Skip to list</a>
		{/if}

		<div class="brain-canvas" bind:this={host} data-testid="brain-canvas"></div>

		<p class="sr-only" role="status" data-testid="brain-status">{statusText}</p>

		{#if vm.refreshing}
			<div class="progress" role="progressbar" aria-label="Refreshing the graph"></div>
		{/if}

		{#if graph && !isEmpty}
			<div class="toolbar-slot" bind:this={toolbarSlot}>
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
					onFilters={showFilters}
					onList={toggleList}
					onFullGraph={() => navigate({ focus: null })}
					onPick={pick}
					bind:searchInput
					bind:listButton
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
				onClose={closeList}
			/>

			{#if selectedNodes.length > 0}
				<BrainSelectionTray
					nodes={selectedNodes}
					{actions}
					{listOpen}
					onRemove={(id) => selection.remove(id)}
					onClear={() => selection.clear()}
					onAction={onTrayAction}
					onEmptied={() => void afterTray()}
				/>
			{/if}

			{#if allHidden}
				<div class="state">
					<div class="state-card" data-testid="brain-state">
						<p class="state-title">No notes match these filters</p>
						<p class="state-body">Every note on the graph is hidden by a filter.</p>
						<Button variant="outline" size="sm" onclick={resetFilters}>Reset filters</Button>
					</div>
				</div>
			{/if}
		{/if}

		{#if vm.state.status === 'loading'}
			<div class="state">
				<p class="state-body" aria-hidden="true" data-testid="brain-state">Mapping your notes…</p>
			</div>
		{:else if vm.state.status === 'failed'}
			<div class="state">
				<div class="state-card" role="alert" data-testid="brain-state">
					<p class="state-title">The graph did not load</p>
					<p class="state-body">{vm.state.message}</p>
					<Button size="sm" onclick={() => void vm.load(request)}>Retry</Button>
				</div>
			</div>
		{:else if vm.state.status === 'missing-focus'}
			<div class="state">
				<div class="state-card" data-testid="brain-state">
					<p class="state-title">That is no longer in your graph</p>
					<p class="state-body">It may have been deleted.</p>
					<Button bind:ref={fullGraphButton} size="sm" onclick={() => navigate({ focus: null })}
						>Show full graph</Button
					>
				</div>
			</div>
		{:else if isEmpty}
			<div class="state">
				<div class="state-card" data-testid="brain-state">
					<p class="state-title">Nothing to map yet</p>
					<p class="state-body">
						Capture a note or a memory and it shows up here, joined to everything it mentions.
					</p>
					<Button href={resolve('home')}>Capture something</Button>
				</div>
			</div>
		{/if}
	</div>

	<BrainReasoningPanel
		bind:this={reasoningPanel}
		bind:open={reasoningOpen}
		{reasoning}
		docked={roomy.current}
		side={wide.current ? 'right' : 'bottom'}
		onFocusLost={() => void afterTray()}
	/>
</div>

<BrainNodeSheet
	{detail}
	side={wide.current ? 'right' : 'bottom'}
	vaultName={vaultName(detail.node?.vaultID)}
	spaceName={spaceName(detail.node)}
/>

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
		display: flex;
		height: var(--brain-height, calc(100dvh - 8rem));
		min-height: 24rem;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) + 6px);
		background: var(--lv-background-base);
	}
	/* Everything over the canvas. A docked reasoning panel takes width from it. */
	.brain-stage {
		position: relative;
		flex: 1 1 auto;
		min-width: 0;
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
