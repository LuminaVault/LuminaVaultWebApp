import {
	forceCollide,
	forceLink,
	forceManyBody,
	forceSimulation,
	forceX,
	forceY,
	type SimulationNode
} from 'd3-force-3d';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomTransform } from 'd3-zoom';
import type { Quadtree } from 'd3-quadtree';
import type { BrainNode, LinkKind } from './brain-api';
import { isHub, type VisibleGraph } from './graph-model';
import type { GraphRenderer, Highlight, RendererFactory } from './renderer';
import {
	buildHitTree,
	fitView,
	fitZoomCap,
	hitTest,
	isFreshGraph,
	LabelBoxes,
	labelOffscreen,
	labelsAvoidEveryPoint,
	labelSpotsInto,
	MAX_RADIUS,
	nodeRadius,
	nextAutoView,
	offerLabel,
	placeLabel,
	recentreOnResize,
	resizeAction,
	settleSliceAction,
	SMALL_GRAPH,
	startPosition,
	topTenthWeight,
	truncateLabel,
	type HitPoint,
	type ViewEvent,
	type LabelSpot
} from './render-2d-helpers';

export {
	buildHitTree,
	fitView,
	fitZoomCap,
	hitTest,
	isFreshGraph,
	LabelBoxes,
	labelOffscreen,
	labelsAvoidEveryPoint,
	labelSpots,
	labelSpotsInto,
	nodeRadius,
	nextAutoView,
	offerLabel,
	placeLabel,
	recentreOnResize,
	resizeAction,
	SMALL_GRAPH,
	topTenthWeight,
	truncateLabel,
	type LabelSpot,
	type ViewEvent
} from './render-2d-helpers';

const SETTLE_ALPHA = 0.02;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 6;
const REHEAT_ALPHA = 0.3;
const EDGE_ALPHA = 0.35;
const LIT_EDGE_ALPHA = 0.9;
const DIM_ALPHA = 0.12;
const MAX_LABELS = 160;
/** How far outside a selected point its ring reaches, in screen px. */
const SELECTED_RING_PX = 4;
const LABEL_PLATE_ALPHA = 0.78;
const LABEL_PX = 11;
const CLICK_SLOP_PX = 4;
const CLICK_MS = 500;
const DOUBLE_CLICK_MS = 400;
const CENTRE_MS = 300;
const MAX_DPR = 2;
const LINK_DISTANCE: Record<LinkKind, number> = {
	link: 60,
	source: 60,
	tag: 40,
	author: 40,
	entity: 40,
	space: 40,
	similar: 90
};

/** The renderer's own position object per id; the caller's BrainNode is never touched. */
type Point = SimulationNode & {
	id: string;
	x: number;
	y: number;
	node: BrainNode;
	r: number;
	hub: boolean;
	colour: string;
	text: string;
	/** Label width in px at LABEL_PX, measured lazily; -1 until then. */
	textWidth: number;
};
type Link = { source: Point | string; target: Point | string; kind: LinkKind };
type Edge = { a: Point; b: Point; kind: LinkKind };
type Press = {
	pointerId: number;
	x: number;
	y: number;
	t: number;
	id: string | null;
	moved: boolean;
	dragging: boolean;
};

function circle(path: Path2D, p: { x: number; y: number }, r: number): void {
	path.moveTo(p.x + r, p.y);
	path.arc(p.x, p.y, r, 0, Math.PI * 2);
}

function roundedRect(path: Path2D, x: number, y: number, w: number, h: number, r: number): void {
	path.moveTo(x + r, y);
	path.arcTo(x + w, y, x + w, y + h, r);
	path.arcTo(x + w, y + h, x, y + h, r);
	path.arcTo(x, y + h, x, y, r);
	path.arcTo(x, y, x + w, y, r);
	path.closePath();
}

const reducedMotion = () =>
	typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const create2DRenderer: RendererFactory = (host, initialTheme, events) => {
	let theme = initialTheme;
	let labelFont = `${LABEL_PX}px ${theme.font}`;
	let highlight: Highlight = { selected: new Set(), hover: null, lit: null };

	// ── Graph state ──────────────────────────────────────────────────
	let byID = new Map<string, Point>();
	const parked = new Map<string, Point>();
	let points: Point[] = [];
	let edges: Edge[] = [];
	let edgeKeys = new Set<string>();
	let byWeight: Point[] = [];
	let colourGroups = new Map<string, Point[]>();
	let hubs: Point[] = [];
	let topTenth = 1;
	let tree: Quadtree<HitPoint> = buildHitTree([]);
	let treeStale = false;

	const linkForce = forceLink<Point, Link>([])
		.id((p) => p.id)
		.distance((l) => LINK_DISTANCE[l.kind]);
	// The constructor starts d3's own timer; stop it at once. Ticks come from
	// the frame loop below, so there is one loop and it pauses with the tab.
	const sim = forceSimulation<Point>([], 2).stop();
	sim
		.numDimensions(2)
		.alphaTarget(0)
		.force('link', linkForce)
		.force('charge', forceManyBody<Point>().strength(-60).distanceMax(400))
		.force('x', forceX<Point>(0).strength(0.04))
		.force('y', forceY<Point>(0).strength(0.04))
		.force(
			'collide',
			forceCollide<Point>((p) => p.r + 2)
		);

	// ── Canvas and view ──────────────────────────────────────────────
	const canvas = document.createElement('canvas');
	canvas.setAttribute('aria-hidden', 'true');
	canvas.style.cssText =
		'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
	const restorePosition = host.style.position;
	if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
	host.appendChild(canvas);
	const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
	const view = select(canvas);

	let width = 0;
	let height = 0;
	let dpr = 1;
	let transform: ZoomTransform = zoomIdentity;
	let centring: { id: string; from: ZoomTransform; start: number } | null = null;

	// ── Loop ─────────────────────────────────────────────────────────
	let frame = 0;
	let inFrame = false;
	let dirty = false;
	let running = false;
	// "The view is still the automatic fit": true until the user zooms, pans or
	// asks to centre a point; a fresh graph restores it (`nextAutoView`). While
	// it holds, a resize refits the whole graph, and so does the settle after a
	// filter changes which points are shown.
	let autoView = true;
	/** Fit on every tick: a fresh graph is laying itself out. */
	let fitEachTick = false;
	/** Fit once the reheated layout settles: the set of points changed. */
	let refitOnSettle = false;
	/** An animated move to a fitted view, after a settle. */
	let fitting: { from: ZoomTransform; to: ZoomTransform; start: number } | null = null;
	/**
	 * Reduced motion: the layout settles out of sight, in slices of about 8 ms
	 * a frame (`settleSliceAction`), and is drawn once when it has.
	 */
	let quiet = false;
	let quietTicks = 0;
	let lastTickMs = 0;
	let destroyed = false;
	let draws = 0;
	/** The draw count last written to `data-draws`. */
	let published = 0;
	/** The canvas holds a picture of the graph, not just the background. */
	let pictured = false;
	let pendingHover: { x: number; y: number } | null = null;
	let hoverID: string | null = null;

	function schedule(): void {
		if (frame !== 0 || inFrame || destroyed || document.hidden) return;
		frame = requestAnimationFrame(onFrame);
	}

	function invalidate(): void {
		dirty = true;
		schedule();
	}

	function onFrame(now: number): void {
		frame = 0;
		inFrame = true;
		if (centring) stepCentring(now);
		if (fitting) stepFitting(now);
		if (quiet) stepQuietSettle();
		if (running) {
			sim.tick();
			treeStale = true;
			dirty = true;
			if (fitEachTick && autoView && !dragging()) applyFit(false);
			if (sim.alpha() < SETTLE_ALPHA) {
				running = false;
				// Framed every tick already: finish exactly. A reheat moved points
				// under a still view: glide to the new fit.
				settleFit(!fitEachTick);
				rebuildTree();
			}
		}
		if (pendingHover) resolveHover(pendingHover);
		// While the layout settles out of sight the last picture stays up.
		if (dirty && !quiet) draw();
		publishDraws();
		publishSettling();
		inFrame = false;
		if (running || quiet || centring || fitting || dirty || pendingHover) schedule();
	}

	function onVisibility(): void {
		if (document.hidden) {
			cancelAnimationFrame(frame);
			frame = 0;
		} else if (running || quiet || centring || fitting || dirty || pendingHover) {
			schedule();
		}
	}

	/** `data-draws` for tests and the perf checks: once a frame at most, and only on change. */
	function publishDraws(): void {
		if (draws === published) return;
		published = draws;
		host.dataset.draws = String(draws);
	}

	/**
	 * `data-settling` while a layout settles out of sight over an empty canvas
	 * (reduced motion, a fresh graph): the page shows a quiet "mapping" note
	 * instead of a bare background. Over a picture already up, nothing is said.
	 */
	function publishSettling(): void {
		const settling = quiet && !pictured;
		if (settling === 'settling' in host.dataset) return;
		if (settling) host.dataset.settling = '';
		else delete host.dataset.settling;
	}

	// ── Layout ───────────────────────────────────────────────────────
	function rebuildTree(): void {
		tree = buildHitTree(points);
		treeStale = false;
	}

	const dragging = () => press?.dragging === true;

	/**
	 * The view that frames the whole graph: a small graph may zoom in to fill
	 * the canvas, a larger one never past 1. Null when there is nothing to frame.
	 */
	function fitTarget(): ZoomTransform | null {
		if (width === 0 || height === 0 || points.length === 0) return null;
		const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
		for (const p of points) {
			if (p.x < b.minX) b.minX = p.x;
			if (p.x > b.maxX) b.maxX = p.x;
			if (p.y < b.minY) b.minY = p.y;
			if (p.y > b.maxY) b.maxY = p.y;
		}
		const t = fitView(b, width, height, fitZoomCap(points.length), MAX_RADIUS, MIN_ZOOM);
		return zoomIdentity.translate(t.x, t.y).scale(t.k);
	}

	/** Moves to the fitted view: at once, or over CENTRE_MS (never under reduced motion). */
	function applyFit(animate: boolean): void {
		const to = fitTarget();
		if (!to) return;
		if (animate && !reducedMotion()) {
			fitting = { from: transform, to, start: performance.now() };
			schedule();
			return;
		}
		fitting = null;
		view.call(zoomer.transform, to);
	}

	/** The layout has settled: refit if a fit was owed and the view is still automatic. */
	function settleFit(animate: boolean): void {
		if ((fitEachTick || refitOnSettle) && autoView && !dragging()) applyFit(animate);
		fitEachTick = false;
		refitOnSettle = false;
	}

	function stepFitting(now: number): void {
		if (!fitting) return;
		const { from, to, start } = fitting;
		const t = Math.min(1, (now - start) / CENTRE_MS);
		const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
		if (t >= 1) fitting = null;
		const k = from.k + (to.k - from.k) * e;
		view.call(
			zoomer.transform,
			zoomIdentity.translate(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e).scale(k)
		);
	}

	/**
	 * Reduced motion: settle out of sight so points do not swim, a slice a
	 * frame, then fit and draw once. Restarts from whatever data is current;
	 * the frame loop stops it on `destroy` and pauses it with the tab.
	 */
	function startQuietSettle(): void {
		running = false;
		quiet = true;
		quietTicks = 0;
		schedule();
	}

	function stepQuietSettle(): void {
		const start = performance.now();
		let sliceTicks = 0;
		for (;;) {
			const action = settleSliceAction(
				{
					alpha: sim.alpha(),
					ticks: quietTicks,
					sliceTicks,
					sliceMs: performance.now() - start,
					lastTickMs
				},
				SETTLE_ALPHA
			);
			if (action === 'yield') break;
			if (action === 'done') {
				quiet = false;
				settleFit(false);
				rebuildTree();
				dirty = true;
				return;
			}
			const t = performance.now();
			sim.tick();
			lastTickMs = performance.now() - t;
			sliceTicks++;
			quietTicks++;
		}
		treeStale = true;
	}

	function startLayout(alpha: number): void {
		sim.alpha(Math.max(sim.alpha(), alpha));
		if (reducedMotion()) {
			startQuietSettle();
			return;
		}
		running = true;
		invalidate();
	}

	/** A new point starts at the mean of its already placed neighbours, or near the centre. */
	function place(p: Point, graph: VisibleGraph, next: Map<string, Point>): void {
		let sx = 0;
		let sy = 0;
		let n = 0;
		for (const id of graph.index.neighbours.get(p.id) ?? []) {
			const q = next.get(id);
			if (q && Number.isFinite(q.x)) {
				sx += q.x;
				sy += q.y;
				n++;
			}
		}
		const at = startPosition(p.id, sx, sy, n);
		p.x = at.x;
		p.y = at.y;
	}

	function setData(graph: VisibleGraph, colourOf: (n: BrainNode) => string): void {
		const known = (id: string) => byID.has(id) || parked.has(id);
		const fresh = isFreshGraph(
			graph.nodes.map((n) => n.id),
			known
		);
		if (fresh) parked.clear();
		const nodesChanged =
			graph.nodes.length !== byID.size || graph.nodes.some((n) => !byID.has(n.id));
		let reshaped = fresh || nodesChanged;
		const next = new Map<string, Point>();
		for (const n of graph.nodes) {
			const old = byID.get(n.id) ?? parked.get(n.id);
			parked.delete(n.id);
			const r = nodeRadius(n);
			if (!old || old.r !== r) reshaped = true;
			const p: Point = old ?? ({ id: n.id, textWidth: -1 } as Point);
			if (!old || old.node.label !== n.label) {
				p.text = truncateLabel(n.label);
				p.textWidth = -1;
			}
			p.node = n;
			p.r = r;
			p.hub = isHub(n);
			p.colour = colourOf(n);
			next.set(n.id, p);
		}
		// A fresh graph is left to d3's own spiral placement.
		if (!fresh) for (const p of next.values()) if (!Number.isFinite(p.x)) place(p, graph, next);

		const links: Link[] = [];
		const keys = new Set<string>();
		for (const e of graph.edges) {
			if (e.from === e.to || !next.has(e.from) || !next.has(e.to)) continue;
			links.push({ source: e.from, target: e.to, kind: e.kind });
			keys.add(`${e.from}\u0000${e.to}\u0000${e.kind}`);
		}
		if (keys.size !== edgeKeys.size || [...keys].some((k) => !edgeKeys.has(k))) reshaped = true;

		// Points a filter hid keep their place, so toggling it back restores the picture.
		for (const [id, p] of byID) if (!next.has(id)) parked.set(id, p);
		byID = next;
		points = [...next.values()];
		edgeKeys = keys;
		byWeight = [...points].sort((a, b) => b.node.weight - a.node.weight);
		topTenth = topTenthWeight(points.map((p) => p.node.weight));
		colourGroups = new Map();
		hubs = [];
		for (const p of points) {
			if (p.hub) hubs.push(p);
			else {
				const group = colourGroups.get(p.colour);
				if (group) group.push(p);
				else colourGroups.set(p.colour, [p]);
			}
		}

		if (points.length === 0) {
			// Nothing to lay out: clear the canvas once and stay idle.
			linkForce.links([]);
			sim.nodes([]);
			edges = [];
			running = false;
			quiet = false;
			rebuildTree();
			invalidate();
			return;
		}
		if (!reshaped) {
			// Same points and links (a recolour): nothing moves.
			invalidate();
			return;
		}
		linkForce.links([]);
		sim.nodes(points);
		linkForce.links(links);
		edges = links.map((l) => ({ a: l.source as Point, b: l.target as Point, kind: l.kind }));
		rebuildTree();
		if (fresh) {
			autoView = nextAutoView(autoView, 'fresh-graph');
			fitEachTick = true;
		} else if (nodesChanged && autoView) {
			refitOnSettle = true;
		}
		startLayout(fresh ? 1 : REHEAT_ALPHA);
	}

	// ── Drawing ──────────────────────────────────────────────────────
	const isSeed = (id: string) => highlight.selected.has(id) || highlight.hover === id;

	/**
	 * Paints the background ourselves: hub interiors and label plates use it,
	 * so it must be the same colour whatever surface the host sits on.
	 */
	function paintBackground(): void {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalAlpha = 1;
		ctx.fillStyle = theme.background;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
	}

	function draw(): void {
		dirty = false;
		const { k, x: tx, y: ty } = transform;
		const lit = highlight.lit;
		paintBackground();
		ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * tx, dpr * ty);

		// The visible world rectangle, padded by the largest point.
		const pad = MAX_RADIUS + 4 / k;
		const x0 = -tx / k - pad;
		const y0 = -ty / k - pad;
		const x1 = (width - tx) / k + pad;
		const y1 = (height - ty) / k + pad;
		const onScreen = (p: Point) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;

		drawEdges(k, lit, x0, y0, x1, y1);
		drawPoints(k, lit, onScreen);
		drawLabels(k, lit, tx, ty);
		draws++;
		pictured = points.length > 0;
	}

	function drawEdges(
		k: number,
		lit: Set<string> | null,
		x0: number,
		y0: number,
		x1: number,
		y1: number
	): void {
		const normal = new Map<LinkKind, Path2D>();
		const bright = new Map<LinkKind, Path2D>();
		const dim = new Path2D();
		const pathFor = (m: Map<LinkKind, Path2D>, kind: LinkKind) => {
			let path = m.get(kind);
			if (!path) m.set(kind, (path = new Path2D()));
			return path;
		};
		for (const { a, b, kind } of edges) {
			if (Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1) continue;
			if (Math.max(a.y, b.y) < y0 || Math.min(a.y, b.y) > y1) continue;
			let path: Path2D;
			if (!lit) path = pathFor(normal, kind);
			else if (lit.has(a.id) && lit.has(b.id) && (isSeed(a.id) || isSeed(b.id)))
				path = pathFor(bright, kind);
			else path = dim;
			path.moveTo(a.x, a.y);
			path.lineTo(b.x, b.y);
		}
		ctx.lineWidth = 1 / k;
		ctx.globalAlpha = DIM_ALPHA;
		ctx.strokeStyle = theme.dim;
		ctx.stroke(dim);
		for (const [m, alpha] of [
			[normal, EDGE_ALPHA],
			[bright, LIT_EDGE_ALPHA]
		] as const) {
			ctx.globalAlpha = alpha;
			for (const [kind, path] of m) {
				ctx.strokeStyle = theme.link[kind];
				ctx.stroke(path);
			}
		}
	}

	function drawPoints(k: number, lit: Set<string> | null, onScreen: (p: Point) => boolean): void {
		// Below about a pixel and a half a point stops reading as a point.
		const floor = 1.5 / k;
		// Build every path first, then paint the dimmed ones underneath.
		const dim = new Path2D();
		const dimRings = new Path2D();
		const rings = new Path2D();
		const fills: [string, Path2D][] = [];
		for (const [colour, group] of colourGroups) {
			const path = new Path2D();
			for (const p of group) {
				if (onScreen(p)) circle(lit && !lit.has(p.id) ? dim : path, p, Math.max(p.r, floor));
			}
			fills.push([colour, path]);
		}
		for (const p of hubs) {
			if (onScreen(p)) circle(lit && !lit.has(p.id) ? dimRings : rings, p, Math.max(p.r, floor));
		}

		ctx.globalAlpha = DIM_ALPHA;
		ctx.fillStyle = theme.dim;
		ctx.fill(dim);
		ctx.lineWidth = 1.5 / k;
		ctx.strokeStyle = theme.dim;
		ctx.stroke(dimRings);

		ctx.globalAlpha = 1;
		for (const [colour, path] of fills) {
			ctx.fillStyle = colour;
			ctx.fill(path);
		}
		// Hubs: rings, hollowed with the background so edges stop at the rim.
		ctx.fillStyle = theme.background;
		ctx.fill(rings);
		ctx.strokeStyle = theme.hub;
		ctx.stroke(rings);

		// Selected: a 2 px ring just outside the point.
		const selected = new Path2D();
		for (const id of highlight.selected) {
			const p = byID.get(id);
			if (p && onScreen(p)) circle(selected, p, Math.max(p.r, floor) + 3 / k);
		}
		ctx.globalAlpha = 1;
		ctx.lineWidth = 2 / k;
		ctx.strokeStyle = theme.highlight;
		ctx.stroke(selected);
	}

	// Label scratch, reused every frame so drawing labels allocates nothing per
	// point: the occupancy grid, the three candidate spots, the spots in view,
	// and the placed labels (point and text anchor).
	const boxes = new LabelBoxes();
	const spots: LabelSpot[] = [];
	const inView: LabelSpot[] = [];
	const placedPoint: Point[] = [];
	const placedX: number[] = [];
	const placedY: number[] = [];
	// This frame's view and output, so `tryLabel` and `screenR` can live at
	// renderer scope instead of being new closures every frame.
	let lk = 1;
	let ltx = 0;
	let lty = 0;
	let lplates: Path2D = new Path2D();
	let lcount = 0;

	function screenR(p: Point): number {
		return Math.max(p.r * lk, 1.5) + (highlight.selected.has(p.id) ? SELECTED_RING_PX : 0);
	}

	function tryLabel(p: Point, force: boolean): void {
		const cx = ltx + p.x * lk;
		const cy = lty + p.y * lk;
		const r = screenR(p);
		if (p.textWidth < 0) p.textWidth = ctx.measureText(p.text).width;
		// Most candidates are off screen while panning a large graph: drop them
		// with arithmetic before touching any storage.
		if (labelOffscreen(cx, cy, r, p.textWidth, LABEL_PX, width, height)) return;
		labelSpotsInto(spots, cx, cy, r, p.textWidth, LABEL_PX);
		// A count rather than `length = 0`: emptying an array releases its
		// storage, and refilling it would allocate again for every label.
		let visible = 0;
		for (let i = 0; i < 3; i++) {
			const s = spots[i];
			if (s.x1 > 0 && s.x0 < width && s.y1 > 0 && s.y0 < height) inView[visible++] = s;
		}
		if (visible === 0) return;
		const at = placeLabel(boxes, inView, force, visible);
		if (!at) return;
		roundedRect(lplates, at.x0, at.y0, at.x1 - at.x0, at.y1 - at.y0, 3);
		placedPoint[lcount] = p;
		placedX[lcount] = at.tx;
		placedY[lcount] = at.ty;
		lcount++;
	}

	function drawLabels(k: number, lit: Set<string> | null, tx: number, ty: number): void {
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.font = labelFont;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'top';
		lk = k;
		ltx = tx;
		lty = ty;
		const selected = highlight.selected;

		// Place first, then paint: one path of plates, then the text on top.
		// Circles claim their space first so a label never half-covers them (a
		// hub ring half under a plate read as a stray "("). A small graph keeps
		// labels off every point; a large one only off hub rings and selected
		// points, or it would lose most of its labels.
		boxes.clear();
		const avoidAll = labelsAvoidEveryPoint(points.length);
		for (let i = 0; i < points.length; i++) {
			const p = points[i];
			if (lit && !lit.has(p.id)) continue;
			if (!avoidAll && !p.hub && !selected.has(p.id)) continue;
			const cx = tx + p.x * k;
			const cy = ty + p.y * k;
			const r = screenR(p) + 1;
			if (cx + r < 0 || cx - r > width || cy + r < 0 || cy - r > height) continue;
			boxes.occupy(cx - r, cy - r, cx + r, cy + r);
		}

		lplates = new Path2D();
		lcount = 0;

		// Selected first (forced), then the rest heaviest first, as `offerLabel`
		// allows; plain loops, so no generator or tuple per point.
		const small = points.length <= SMALL_GRAPH;
		if (selected.size > 0) {
			for (let i = 0; i < byWeight.length && lcount < MAX_LABELS; i++) {
				if (selected.has(byWeight[i].id)) tryLabel(byWeight[i], true);
			}
		}
		for (let i = 0; i < byWeight.length && lcount < MAX_LABELS; i++) {
			const p = byWeight[i];
			if (selected.has(p.id)) continue;
			if (offerLabel(p.id, p.node.weight, lit, k, topTenth, small)) tryLabel(p, false);
		}

		// A plate rather than a stroked halo: edges no longer show through the
		// gaps between letters and words.
		ctx.globalAlpha = LABEL_PLATE_ALPHA;
		ctx.fillStyle = theme.background;
		ctx.fill(lplates);
		ctx.globalAlpha = 1;
		ctx.fillStyle = theme.label;
		for (let i = 0; i < lcount; i++) ctx.fillText(placedPoint[i].text, placedX[i], placedY[i]);
	}

	// ── Input ────────────────────────────────────────────────────────
	let press: Press | null = null;
	let lastClick: { id: string; t: number } | null = null;
	const pointers = new Set<number>();

	function pointAt(x: number, y: number): string | null {
		if (treeStale) rebuildTree();
		const [wx, wy] = transform.invert([x, y]);
		return hitTest(tree, wx, wy, transform.k);
	}

	function resolveHover(at: { x: number; y: number }): void {
		pendingHover = null;
		const id = pointAt(at.x, at.y);
		if (id === hoverID) return;
		hoverID = id;
		canvas.style.cursor = id ? 'pointer' : '';
		events.onHover(id);
	}

	const zoomer = zoom<HTMLCanvasElement, unknown>()
		.scaleExtent([MIN_ZOOM, MAX_ZOOM])
		.filter((event: MouseEvent | TouchEvent | WheelEvent) => {
			if (event.type === 'wheel') return true;
			if ((event as MouseEvent).button) return false;
			// A press on a point drags the point, not the view.
			if (event.type === 'mousedown' || event.type === 'touchstart') {
				if (press?.id && pointers.size <= 1) return false;
			}
			return !event.ctrlKey;
		})
		.on('zoom', (event: D3ZoomEvent<HTMLCanvasElement, unknown>) => {
			transform = event.transform;
			const source = event.sourceEvent as Event | null;
			if (source) {
				// The user moved the view: no animation or refit may move it back.
				centring = null;
				fitting = null;
				const kind: ViewEvent = source.type === 'mousemove' ? 'user-pan' : 'user-zoom';
				autoView = nextAutoView(autoView, kind);
			}
			invalidate();
		});
	view.call(zoomer).on('dblclick.zoom', null);

	function endDrag(): void {
		if (!press?.dragging) return;
		// The point may have left the graph mid-drag; cool down either way.
		sim.alphaTarget(0);
		const p = byID.get(press.id as string) ?? parked.get(press.id as string);
		if (p) {
			p.fx = null;
			p.fy = null;
		}
		if (reducedMotion()) startQuietSettle();
	}

	function onPointerDown(e: PointerEvent): void {
		pointers.add(e.pointerId);
		if (pointers.size > 1) {
			// A second finger: this is a pinch, not a click or a drag.
			endDrag();
			press = null;
			return;
		}
		if (e.button !== 0) return;
		press = {
			pointerId: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			t: performance.now(),
			id: pointAt(e.offsetX, e.offsetY),
			moved: false,
			dragging: false
		};
		canvas.setPointerCapture(e.pointerId);
	}

	function onPointerMove(e: PointerEvent): void {
		if (!press || e.pointerId !== press.pointerId) {
			if (!press) {
				pendingHover = { x: e.offsetX, y: e.offsetY };
				schedule();
			}
			return;
		}
		if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK_SLOP_PX) {
			press.moved = true;
		}
		const p = press.id && press.moved ? byID.get(press.id) : undefined;
		if (!p) return;
		const [wx, wy] = transform.invert([e.offsetX, e.offsetY]);
		p.fx = wx;
		p.fy = wy;
		if (!press.dragging) {
			press.dragging = true;
			// The camera must not move under a point being dragged (per-tick and
			// resize fits check `dragging()`), but the view is still automatic.
			autoView = nextAutoView(autoView, 'point-drag');
			fitting = null;
			// The point follows the pointer, settled or not.
			quiet = false;
			sim.alphaTarget(REHEAT_ALPHA);
			sim.alpha(Math.max(sim.alpha(), REHEAT_ALPHA));
			running = true;
		}
		invalidate();
	}

	function onPointerUp(e: PointerEvent): void {
		pointers.delete(e.pointerId);
		if (!press || e.pointerId !== press.pointerId) return;
		const done = press;
		endDrag();
		press = null;
		if (done.dragging) return;
		const now = performance.now();
		const still =
			!done.moved && Math.hypot(e.clientX - done.x, e.clientY - done.y) <= CLICK_SLOP_PX;
		if (!still || now - done.t > CLICK_MS) return;
		if (!done.id) {
			lastClick = null;
			events.onBackgroundClick();
			return;
		}
		if (lastClick && lastClick.id === done.id && now - lastClick.t <= DOUBLE_CLICK_MS) {
			lastClick = null;
			events.onNodeOpen(done.id);
			return;
		}
		lastClick = { id: done.id, t: now };
		events.onNodeClick(done.id, e.shiftKey || e.metaKey || e.ctrlKey);
	}

	function onPointerCancel(e: PointerEvent): void {
		pointers.delete(e.pointerId);
		if (press?.pointerId !== e.pointerId) return;
		endDrag();
		press = null;
	}

	function onPointerLeave(): void {
		if (press) return;
		pendingHover = null;
		if (hoverID !== null) {
			hoverID = null;
			canvas.style.cursor = '';
			events.onHover(null);
		}
	}

	canvas.addEventListener('pointerdown', onPointerDown);
	canvas.addEventListener('pointermove', onPointerMove);
	canvas.addEventListener('pointerup', onPointerUp);
	canvas.addEventListener('pointercancel', onPointerCancel);
	canvas.addEventListener('pointerleave', onPointerLeave);
	document.addEventListener('visibilitychange', onVisibility);

	// ── View ─────────────────────────────────────────────────────────
	/** Where the view must be for `p` to sit in the middle at zoom `k`. */
	function centredOn(p: Point, k: number): ZoomTransform {
		return zoomIdentity.translate(width / 2 - p.x * k, height / 2 - p.y * k).scale(k);
	}

	function stepCentring(now: number): void {
		if (!centring) return;
		const { id, from, start } = centring;
		const p = byID.get(id);
		if (!p) {
			centring = null;
			return;
		}
		// Aim at where the point is now: it may still be moving with the layout.
		const to = centredOn(p, from.k);
		const t = Math.min(1, (now - start) / CENTRE_MS);
		const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
		const x = from.x + (to.x - from.x) * e;
		const y = from.y + (to.y - from.y) * e;
		if (t >= 1) centring = null;
		view.call(zoomer.transform, zoomIdentity.translate(x, y).scale(from.k));
	}

	function centreOn(id: string): void {
		const p = byID.get(id);
		if (!p) return;
		// An explicit request outranks the automatic fit, now and on later resizes.
		autoView = nextAutoView(autoView, 'centre-on');
		fitting = null;
		if (reducedMotion()) {
			centring = null;
			view.call(zoomer.transform, centredOn(p, transform.k));
			return;
		}
		centring = { id, from: transform, start: performance.now() };
		schedule();
	}

	function resize(): void {
		if (destroyed) return;
		const w = host.clientWidth;
		const h = host.clientHeight;
		const ratio = Math.min(MAX_DPR, window.devicePixelRatio || 1);
		// A collapsed host (display: none) keeps the last size and view.
		if (w === 0 || h === 0 || (w === width && h === height && ratio === dpr)) return;
		const first = width === 0;
		const next = first
			? { k: 1, x: w / 2, y: h / 2 }
			: recentreOnResize(transform, width, height, w, h);
		width = w;
		height = h;
		dpr = ratio;
		canvas.width = Math.max(1, Math.round(w * dpr));
		canvas.height = Math.max(1, Math.round(h * dpr));
		// While the view is still the automatic fit, frame the whole graph for
		// the new size, at once so it does not slide while a panel animates.
		// Otherwise keep the world point at the middle of the view in the middle.
		// Neither starts or reheats the simulation.
		if (resizeAction(autoView && points.length > 0, dragging()) === 'refit') {
			applyFit(false);
		} else {
			fitting = null;
			view.call(zoomer.transform, zoomIdentity.translate(next.x, next.y).scale(next.k));
		}
		// Setting canvas.width cleared the bitmap. A ResizeObserver callback runs
		// after this frame's rAF callbacks and before paint, so draw now or the
		// blank canvas reaches the screen for a frame. A layout settling out of
		// sight is not drawn half way: the background shows until it settles.
		if (quiet) {
			paintBackground();
			pictured = false;
			dirty = true;
		} else if (!document.hidden && !inFrame) {
			draw();
			// `data-draws` is written from the frame loop.
			schedule();
		} else invalidate();
	}

	const observer = new ResizeObserver(() => resize());
	observer.observe(host);

	// Moving to a screen with another pixel ratio resizes nothing, so watch the
	// ratio itself. The query names the current value, so re-arm after each change.
	let dprQuery: MediaQueryList | null = null;
	function watchPixelRatio(): void {
		dprQuery?.removeEventListener('change', onPixelRatio);
		dprQuery = null;
		if (typeof matchMedia !== 'function') return;
		dprQuery = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
		dprQuery.addEventListener('change', onPixelRatio);
	}
	function onPixelRatio(): void {
		resize();
		watchPixelRatio();
	}
	watchPixelRatio();
	resize();

	const renderer: GraphRenderer = {
		setData,
		setHighlight(h) {
			highlight = h;
			invalidate();
		},
		setTheme(next) {
			if (next.font !== theme.font) {
				for (const p of points) p.textWidth = -1;
				for (const p of parked.values()) p.textWidth = -1;
			}
			theme = next;
			labelFont = `${LABEL_PX}px ${theme.font}`;
			invalidate();
		},
		centreOn,
		positionOf(id) {
			const p = byID.get(id);
			return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;
		},
		resize,
		destroy() {
			if (destroyed) return;
			destroyed = true;
			cancelAnimationFrame(frame);
			frame = 0;
			sim.stop();
			sim.nodes([]);
			observer.disconnect();
			dprQuery?.removeEventListener('change', onPixelRatio);
			dprQuery = null;
			document.removeEventListener('visibilitychange', onVisibility);
			canvas.removeEventListener('pointerdown', onPointerDown);
			canvas.removeEventListener('pointermove', onPointerMove);
			canvas.removeEventListener('pointerup', onPointerUp);
			canvas.removeEventListener('pointercancel', onPointerCancel);
			canvas.removeEventListener('pointerleave', onPointerLeave);
			view.on('.zoom', null);
			canvas.remove();
			host.style.position = restorePosition;
			delete host.dataset.draws;
			delete host.dataset.settling;
		}
	};
	return renderer;
};
