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
	hitTest,
	labelVisible,
	LabelBoxes,
	MAX_RADIUS,
	nodeRadius,
	topTenthWeight,
	truncateLabel,
	type HitPoint
} from './render-2d-helpers';

export {
	buildHitTree,
	hitTest,
	labelVisible,
	LabelBoxes,
	nodeRadius,
	topTenthWeight,
	truncateLabel
} from './render-2d-helpers';

const SETTLE_ALPHA = 0.02;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 6;
const REHEAT_ALPHA = 0.3;
const EDGE_ALPHA = 0.35;
const LIT_EDGE_ALPHA = 0.9;
const DIM_ALPHA = 0.12;
const MAX_LABELS = 160;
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

const reducedMotion = () =>
	typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const create2DRenderer: RendererFactory = (host, initialTheme, events) => {
	let theme = initialTheme;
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
	let centring: { from: ZoomTransform; to: ZoomTransform; start: number } | null = null;

	// ── Loop ─────────────────────────────────────────────────────────
	let frame = 0;
	let inFrame = false;
	let dirty = false;
	let running = false;
	let autoFit = false;
	let destroyed = false;
	let draws = 0;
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
		if (running) {
			sim.tick();
			treeStale = true;
			dirty = true;
			if (autoFit) fitView();
			if (sim.alpha() < SETTLE_ALPHA) {
				running = false;
				autoFit = false;
				rebuildTree();
			}
		}
		if (pendingHover) resolveHover(pendingHover);
		if (dirty) draw();
		inFrame = false;
		if (running || centring || dirty || pendingHover) schedule();
	}

	function onVisibility(): void {
		if (document.hidden) {
			cancelAnimationFrame(frame);
			frame = 0;
		} else if (running || centring || dirty || pendingHover) {
			schedule();
		}
	}

	// ── Layout ───────────────────────────────────────────────────────
	function rebuildTree(): void {
		tree = buildHitTree(points);
		treeStale = false;
	}

	/**
	 * Frames the whole graph, never zooming in past 1. Runs only while a fresh
	 * graph lays itself out and the user has not yet panned or zoomed.
	 */
	function fitView(): void {
		if (width === 0 || height === 0 || points.length === 0) return;
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (const p of points) {
			if (p.x < minX) minX = p.x;
			if (p.x > maxX) maxX = p.x;
			if (p.y < minY) minY = p.y;
			if (p.y > maxY) maxY = p.y;
		}
		const margin = MAX_RADIUS * 2 + 24;
		const fit = Math.min(width / (maxX - minX + margin), height / (maxY - minY + margin));
		const k = Math.max(MIN_ZOOM, Math.min(1, fit));
		const x = width / 2 - ((minX + maxX) / 2) * k;
		const y = height / 2 - ((minY + maxY) / 2) * k;
		view.call(zoomer.transform, zoomIdentity.translate(x, y).scale(k));
	}

	function startLayout(alpha: number): void {
		sim.alpha(Math.max(sim.alpha(), alpha));
		if (reducedMotion()) {
			// Settle in one go so points do not swim, then draw once.
			for (let i = 0; i < 1000 && sim.alpha() >= SETTLE_ALPHA; i++) sim.tick();
			running = false;
			if (autoFit) fitView();
			autoFit = false;
			rebuildTree();
			invalidate();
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
		const spread = n > 0 ? 8 : 30;
		p.x = (n > 0 ? sx / n : 0) + (Math.random() - 0.5) * spread;
		p.y = (n > 0 ? sy / n : 0) + (Math.random() - 0.5) * spread;
	}

	function setData(graph: VisibleGraph, colourOf: (n: BrainNode) => string): void {
		const known = (id: string) => byID.has(id) || parked.has(id);
		const fresh = !graph.nodes.some((n) => known(n.id));
		if (fresh) parked.clear();
		let reshaped = fresh || graph.nodes.length !== byID.size;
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
		autoFit = fresh;
		startLayout(fresh ? 1 : REHEAT_ALPHA);
	}

	// ── Drawing ──────────────────────────────────────────────────────
	const isSeed = (id: string) => highlight.selected.has(id) || highlight.hover === id;

	function draw(): void {
		dirty = false;
		const { k, x: tx, y: ty } = transform;
		const lit = highlight.lit;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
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
		host.dataset.draws = String(draws);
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
		const circle = (path: Path2D, p: Point, r: number) => {
			path.moveTo(p.x + r, p.y);
			path.arc(p.x, p.y, r, 0, Math.PI * 2);
		};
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

	function drawLabels(k: number, lit: Set<string> | null, tx: number, ty: number): void {
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.font = `${LABEL_PX}px ${theme.font}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'top';
		ctx.lineJoin = 'round';
		ctx.lineWidth = 3;
		ctx.strokeStyle = theme.background;
		ctx.fillStyle = theme.label;

		const boxes = new LabelBoxes();
		let count = 0;
		const tryLabel = (p: Point, isLit: boolean, force: boolean) => {
			const sx = tx + p.x * k;
			const sy = ty + p.y * k + Math.max(p.r * k, 1.5) + 3;
			if (p.textWidth < 0) p.textWidth = ctx.measureText(p.text).width;
			const half = p.textWidth / 2 + 2;
			if (sx + half < 0 || sx - half > width || sy > height || sy + LABEL_PX < 0) return;
			if (!boxes.place(sx - half, sy, sx + half, sy + LABEL_PX + 2, force)) return;
			ctx.globalAlpha = lit && !isLit ? DIM_ALPHA : 1;
			ctx.strokeText(p.text, sx, sy);
			ctx.fillText(p.text, sx, sy);
			count++;
		};

		// Selected first (always), then lit, then the rest, each heaviest first.
		for (const id of highlight.selected) {
			const p = byID.get(id);
			if (p && count < MAX_LABELS) tryLabel(p, true, true);
		}
		for (const pass of [true, false]) {
			for (const p of byWeight) {
				if (count >= MAX_LABELS) return;
				if (highlight.selected.has(p.id)) continue;
				const isLit = lit !== null && lit.has(p.id);
				if (isLit !== pass) continue;
				if (labelVisible(p.node, k, topTenth, isLit)) tryLabel(p, isLit, false);
			}
		}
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
			if (event.sourceEvent) {
				centring = null;
				autoFit = false;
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
	function stepCentring(now: number): void {
		if (!centring) return;
		const { from, to, start } = centring;
		const t = Math.min(1, (now - start) / CENTRE_MS);
		const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
		const k = from.k + (to.k - from.k) * e;
		const x = from.x + (to.x - from.x) * e;
		const y = from.y + (to.y - from.y) * e;
		if (t >= 1) centring = null;
		view.call(zoomer.transform, zoomIdentity.translate(x, y).scale(k));
	}

	function centreOn(id: string): void {
		const p = byID.get(id);
		if (!p) return;
		const k = transform.k;
		const to = zoomIdentity.translate(width / 2 - p.x * k, height / 2 - p.y * k).scale(k);
		if (reducedMotion()) {
			centring = null;
			view.call(zoomer.transform, to);
			return;
		}
		centring = { from: transform, to, start: performance.now() };
		schedule();
	}

	function resize(): void {
		const w = host.clientWidth;
		const h = host.clientHeight;
		const ratio = Math.min(MAX_DPR, window.devicePixelRatio || 1);
		// A collapsed host (display: none) keeps the last size and view.
		if (w === 0 || h === 0 || (w === width && h === height && ratio === dpr)) return;
		const first = width === 0;
		const dx = (w - width) / 2;
		const dy = (h - height) / 2;
		width = w;
		height = h;
		dpr = ratio;
		canvas.width = Math.max(1, Math.round(w * dpr));
		canvas.height = Math.max(1, Math.round(h * dpr));
		// Keep the middle of the graph in the middle of the view.
		const next = first
			? zoomIdentity.translate(w / 2, h / 2)
			: zoomIdentity.translate(transform.x + dx, transform.y + dy).scale(transform.k);
		view.call(zoomer.transform, next);
		invalidate();
	}

	const observer = new ResizeObserver(() => resize());
	observer.observe(host);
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
			invalidate();
		},
		centreOn,
		resize,
		destroy() {
			destroyed = true;
			cancelAnimationFrame(frame);
			frame = 0;
			sim.stop();
			sim.nodes([]);
			observer.disconnect();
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
		}
	};
	return renderer;
};
