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
		isAuthorFocus,
		type BrainNode,
		type GraphRequest,
		type LinkKind
	} from '#lib/brain/brain-api.js';
	import { BrainGraphViewModel } from '#lib/brain/brain-graph-view-model.svelte.js';
	import { brainSearch, readBrainURL, type BrainURLState } from '#lib/brain/brain-url.js';
	import { loadPrefs, savePrefs } from '#lib/brain/brain-prefs.js';
	import { keepFitted } from '#lib/brain/fit-height.js';
	import {
		colourKey,
		colourLegend,
		defaultFilters,
		isHub,
		noSimilarFound,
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
	import { RendererSwitch, SWITCH_NOTES } from '#lib/brain/renderer-switch.svelte.js';
	import { GraphSelection } from '#lib/brain/selection.svelte.js';
	import {
		runTrayAction,
		trayActions,
		withReasoning,
		type TrayActionID
	} from '#lib/brain/tray-actions.js';
	import BrainFilterPanel from '#lib/components/brain/BrainFilterPanel.svelte';
	import BrainGraphState from '#lib/components/brain/BrainGraphState.svelte';
	import BrainListView from '#lib/components/brain/BrainListView.svelte';
	import BrainNodeSheet from '#lib/components/brain/BrainNodeSheet.svelte';
	import BrainReasoningPanel from '#lib/components/brain/BrainReasoningPanel.svelte';
	import BrainSelectionTray from '#lib/components/brain/BrainSelectionTray.svelte';
	import BrainToolbar from '#lib/components/brain/BrainToolbar.svelte';
	import { session } from '#lib/stores/session.svelte.js';
	import { THEME_ATTRIBUTE } from '#lib/theme/themes.js';

	const vm = new BrainGraphViewModel();
	const selection = new GraphSelection();
	const reasoning = new ReasoningViewModel();
	const detail = new NodeDetail();
	const wide = new MediaQuery('min-width: 52rem');

	const prefs = loadPrefs();
	let filters = $state<GraphFilters>(prefs.filters);
	/** The last 2D/3D pick; a URL without `?view=` shows it. */
	let storedView = $state(prefs.view ?? '2d');
	let panelOpen = $state(false);
	let listOpen = $state(false);
	/** Sticky: once similar edges are asked for, later refetches keep them so the toggle stays in place. */
	let needSimilar = $state(prefs.filters.links.similar);
	let theme = $state.raw<GraphTheme>(readGraphTheme());
	/** Said once (after a switch, or when the graph goes stale) until the selection changes. */
	let viewNote = $state.raw<{ text: string; selected: string[] } | null>(null);
	/** The page's width in rem: the reasoning panel docks by it, not by the window. */
	let pageRem = $state(0);
	const renderers = new RendererSwitch({
		create2D: create2DRenderer,
		onUnavailable: () => {
			pickView('2d');
			toast.error('The 3D view is not available on this device.', { id: 'brain-3d' });
		},
		onSwap: (shown) => (viewNote = { text: SWITCH_NOTES[shown], selected: selection.selected })
	});
	const renderer = $derived(renderers.current);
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
	const url = $derived(readBrainURL(page.url.searchParams, storedView));
	const request = $derived<GraphRequest>({
		vaults: url.vaults,
		focus: url.focus,
		depth: url.depth,
		similar: needSimilar
	});
	const requestKey = $derived(graphQuery(request));
	/** Focused on anything but an author: no author links, and a depth to choose. */
	const plainFocus = $derived(url.focus !== null && !isAuthorFocus(url.focus));
	/** On its own: `url` is new on every URL change, and the renderer follows only this. */
	const view = $derived(url.view);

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

	/** The view model decides whether a request needs the server; this only tells it. */
	$effect(() => {
		void requestKey;
		// Untracked: `sync` reads its own state, and this effect must re-run for
		// a new request only, never for the response.
		untrack(() => vm.sync(request));
	});

	// ── Graph and derivations ────────────────────────────────────────
	const graph = $derived(vm.state.status === 'loaded' ? vm.state.graph : null);
	const knownVaults = $derived(vm.knownVaults);
	const vaultOrder = $derived(knownVaults.map((v) => v.id));
	/** Upper-cased keys: the server writes vault ids that way; a session or a URL may not. */
	const vaultNames = $derived(new Map(knownVaults.map((v) => [v.id.toUpperCase(), v.name])));
	/** A string, so a `?view=` change (a new `url` object) does not rebuild the graph. */
	const vaultKey = $derived(url.vaults?.join(',') ?? '');
	/** Upper-cased, like the URL's: chips compare vault ids in either case. */
	const activeVaults = $derived(
		new Set((vaultKey ? vaultKey.split(',') : vaultOrder).map((v) => v.toUpperCase()))
	);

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
	/** The server cut the item window: how many notes and memories it sent. */
	const truncatedTo = $derived(
		graph?.truncated ? graph.nodes.filter((n) => !isHub(n)).length : null
	);
	const legend = $derived.by(() => {
		if (!visible || filters.colourBy === 'vault') return null;
		const { keys, more } = colourLegend(visible, filters.colourBy, nodeLabel);
		const entries = keys.map((k) => ({ ...k, colour: categoryColour(theme, k.key, colourOrder) }));
		return { keys: entries, more };
	});
	/** Docked beside the canvas when the page has room; a sheet otherwise. */
	const docked = $derived(pageRem >= 56);
	/** Docked with the list open, the canvas between them would be under 24rem. */
	const crampedWithList = $derived(pageRem - 22 - 22.5 < 24);

	/** What stands in for the graph, if anything. */
	const stateKind = $derived.by(() => {
		const status = vm.state.status;
		if (status === 'loading' || status === 'failed' || status === 'missing-focus') return status;
		return isEmpty ? 'empty' : allHidden ? 'all-hidden' : null;
	});
	/** A vault set the account cannot read is a 403 (or a 400 for a malformed id). */
	const failure = $derived.by(() => {
		if (vm.state.status !== 'failed') return '';
		const { code, message } = vm.state;
		return url.vaults && (code === 403 || code === 400)
			? 'Some of these vaults are not available to you.'
			: message;
	});

	/** Said through one live region that never leaves the page, so changes are announced. */
	const statusText = $derived.by(() => {
		if (vm.state.status === 'loading') return 'Mapping your notes…';
		if (vm.state.status === 'missing-focus') return 'That is no longer in your graph';
		if (vm.state.status === 'failed') return '';
		if (isEmpty) return 'Nothing to map yet';
		if (allHidden) return 'No notes match these filters';
		if (vm.refreshing) return 'Refreshing the graph';
		if (viewNote?.selected === selection.selected) return viewNote.text;
		if (selectedNodes.length > 0) return `${selectedNodes.length} selected`;
		return '';
	});

	const busy = $derived(
		vm.refreshing ? 'Refreshing the graph' : renderers.loading ? 'Loading the 3D view' : null
	);

	const filterCount = $derived.by(() => {
		const base = defaultFilters();
		let n = LINK_KINDS.filter((k) => filters.links[k] !== base.links[k]).length;
		if (filters.showOrphans !== base.showOrphans) n++;
		if (url.vaults) n++;
		return n;
	});

	// ── Renderer: prune, then data, then highlight ───────────────────
	let shownRenderer: GraphRenderer | null = null;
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
		// A renderer fresh from a switch has its theme and nothing else.
		if (r !== shownRenderer)
			[shownRenderer, shownTheme, shownGraph] = [r, renderers.createdWith, null];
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
		if (!host || !pageEl) return;
		renderers.attach(host, () => theme, {
			onNodeClick: (id, additive) => selection.click(id, additive),
			onNodeOpen: (id) => {
				if (!selection.selected.includes(id)) selection.selectGroup([id], false);
			},
			onBackgroundClick: () => selection.clear(),
			onHover: (id) => selection.setHover(id)
		});

		// Light/dark and the accent variant both restyle <html>; the canvas
		// cannot follow CSS on its own, so hand it a fresh snapshot.
		const observer = new MutationObserver(() => (theme = readGraphTheme()));
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['class', THEME_ATTRIBUTE]
		});

		const unfit = keepFitted(pageEl);
		const el = pageEl;
		const measure = new ResizeObserver(() => {
			const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
			pageRem = el.clientWidth / rem;
		});
		measure.observe(el);

		return () => {
			measure.disconnect();
			unfit();
			observer.disconnect();
			vm.dispose();
			reasoning.dispose();
			detail.dispose();
			renderers.destroy();
		};
	});
	renderers.follow(() => view);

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

	/** A focused graph marks its focus, unless something is already selected. Never a request. */
	let marked: typeof graph = null;
	$effect(() => {
		const g = graph;
		const focus = vm.loaded?.focus?.toUpperCase();
		if (!g || !focus || g === marked) return;
		marked = g;
		const hit = g.nodes.find((n) => n.id.toUpperCase() === focus);
		untrack(() => {
			if (hit && selection.selected.length === 0) selection.selectGroup([hit.id], false);
		});
	});

	/** Docking with the list open would crush the canvas between them: the list gives way. */
	$effect(() => {
		if (!docked || !reasoningOpen || !crampedWithList) return;
		untrack(() => {
			if (listOpen) closeList();
		});
	});

	// ── Prefs and notices ────────────────────────────────────────────
	$effect(() => savePrefs({ filters, view: storedView }));

	/** A refresh starting is news of its own; an earlier note is not said again after it. */
	$effect(() => {
		if (vm.refreshing) untrack(() => (viewNote = null));
	});

	/** Said once when the graph on screen stops matching the controls. */
	$effect(() => {
		if (!vm.stale) return;
		untrack(() => (viewNote = { text: 'Showing an earlier graph', selected: selection.selected }));
	});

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
	/** A pick is kept for the next visit; until another, a URL without `?view=` shows it. */
	function pickView(next: '2d' | '3d'): void {
		storedView = next;
		navigate({ view: next });
	}

	function setLink(kind: LinkKind, on: boolean): void {
		filters.links[kind] = on;
		if (kind === 'similar' && on && !needSimilar) needSimilar = true;
	}

	function toggleVault(id: string): void {
		const all = vaultOrder;
		const wasOn = activeVaults.has(id.toUpperCase());
		if (wasOn && activeVaults.size === 1) return;
		const next = all.filter((v) => (v === id ? !wasOn : activeVaults.has(v.toUpperCase())));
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
				reasoning.prefill(query);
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

	function nodeLabel(id: string): string | null {
		return graph?.nodes.find((n) => n.id === id)?.label ?? null;
	}

	function vaultName(id: string | null | undefined): string | null {
		return id ? (vaultNames.get(id.toUpperCase()) ?? null) : null;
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

	/** The closed list is inert, so the skip link opens it before moving focus in. */
	async function skipToList(event: MouseEvent): Promise<void> {
		event.preventDefault();
		listOpen = true;
		await tick();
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
		<!-- Shown by the canvas's `data-settling`: reduced motion lays a fresh graph out of sight. -->
		<p class="settling" aria-hidden="true" data-testid="brain-settling">Mapping your notes…</p>

		<p class="sr-only" role="status" data-testid="brain-status">{statusText}</p>

		{#if busy}
			<div class="progress" role="progressbar" aria-label={busy}></div>
		{/if}

		{#if graph && !isEmpty}
			<div class="toolbar-slot" bind:this={toolbarSlot}>
				<BrainToolbar
					nodes={visible?.nodes ?? []}
					notes={items.length}
					links={linkCount}
					{truncatedTo}
					stale={vm.stale}
					onRetry={() => void vm.retry()}
					{view}
					{filterCount}
					{panelOpen}
					{listOpen}
					focused={url.focus !== null}
					{vaultName}
					onView={pickView}
					onFilters={showFilters}
					onList={toggleList}
					onFullGraph={() => navigate({ focus: null })}
					onPick={pick}
					bind:searchInput
					bind:listButton
				/>
			</div>

			<!-- Before the list, so Tab reaches the tray without walking every row. -->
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

			<BrainListView
				bind:this={listView}
				{items}
				selected={selection.selected}
				open={listOpen}
				{truncatedTo}
				{vaultName}
				linkCount={edgeCount}
				onActivate={(id, additive) => selection.click(id, additive)}
				onClose={closeList}
			/>
		{/if}

		{#if stateKind}
			<BrainGraphState
				kind={stateKind}
				message={failure}
				onRetry={() => void vm.retry()}
				onAllVaults={url.vaults ? () => navigate({ vaults: null }) : null}
				onFullGraph={() => navigate({ focus: null })}
				onResetFilters={resetFilters}
				bind:fullGraphButton
			/>
		{/if}
	</div>

	<BrainReasoningPanel
		bind:this={reasoningPanel}
		bind:open={reasoningOpen}
		{reasoning}
		{docked}
		side={wide.current ? 'right' : 'bottom'}
		vaultName={vaultName(session.activeVaultId)}
		onFocusLost={() => void afterTray()}
	/>
</div>

<BrainNodeSheet
	{detail}
	side={wide.current ? 'right' : 'bottom'}
	vaultName={vaultName(detail.node?.vaultID)}
	spaceName={detail.node?.spaceID ? nodeLabel(`space:${detail.node.spaceID}`) : null}
	activeVaultId={session.activeVaultId}
/>

<BrainFilterPanel
	bind:open={panelOpen}
	side={wide.current ? 'right' : 'bottom'}
	{filters}
	vaults={knownVaults}
	{activeVaults}
	vaultColour={filters.colourBy === 'vault' ? vaultColour : null}
	{legend}
	noAuthors={plainFocus}
	noSimilar={noSimilarFound(graph, vm.loaded, filters.links.similar)}
	focused={plainFocus}
	depth={url.depth}
	onLink={setLink}
	onVault={toggleVault}
	onColourBy={(by: ColourBy) => (filters.colourBy = by)}
	onOrphans={(on) => (filters.showOrphans = on)}
	onDepth={(depth) => navigate({ depth })}
	onReset={resetFilters}
/>

<style>
	/* Height set by keepFitted(); the fallback is close enough for the first frame. */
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

	/* Where the first load's "Mapping your notes…" stood, so the two read as one wait. */
	.settling {
		position: absolute;
		inset: 0;
		z-index: 10;
		display: none;
		place-items: center;
		margin: 0;
		padding: 1.5rem;
		font-size: 0.875rem;
		color: var(--muted-foreground);
		pointer-events: none;
	}
	.brain-canvas:global([data-settling]) + .settling {
		display: grid;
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
</style>
