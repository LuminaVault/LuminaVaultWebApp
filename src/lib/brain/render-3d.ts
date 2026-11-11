// The 3D "Constellation" view: a night sky of soft points with faint lines
// between related ones. One `Points` for every note, memory and hub, one
// `LineSegments` for the constellation lines, one `Points` for selection rings
// and one for the far sky. No meshes per point, no post-processing. Frames are
// drawn only when something changes, or while the idle auto-rotate or a
// `centreOn` ease runs; an idle scene draws nothing.
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Color,
	DynamicDrawUsage,
	LineSegments,
	Matrix4,
	NormalBlending,
	PerspectiveCamera,
	Points,
	Scene,
	ShaderMaterial,
	SRGBColorSpace,
	Vector3,
	WebGLRenderer,
	type Blending
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LINK_KINDS, type BrainNode, type LinkKind } from './brain-api';
import { constellationPositions, mix32 } from './constellation-layout';
import { isHub, type VisibleGraph } from './graph-model';
import {
	isFreshGraph,
	LabelBoxes,
	labelSpotsInto,
	nodeRadius,
	placeLabel,
	truncateLabel,
	type LabelSpot
} from './render-2d-helpers';
import {
	autoRotateAllowed,
	AUTO_ROTATE_IDLE_MS,
	constellationEdges,
	easeInOutCubic,
	frameCloud,
	growCapacity,
	isLightBackground,
	MAX_DPR,
	parseColour,
	pickStar,
	projectPoints,
	rankLabels,
	restingEdges,
	starBrightness,
	starPixelSize,
	TIER_HIDDEN,
	TIER_LIT,
	TIER_OTHER,
	TIER_SELECTED,
	viewPlanePosition,
	type RGB
} from './render-3d-helpers';
import {
	BACKDROP_FRAGMENT,
	BACKDROP_VERTEX,
	LINE_FRAGMENT,
	LINE_VERTEX,
	RING_FRAGMENT,
	RING_VERTEX,
	STAR_FRAGMENT,
	STAR_VERTEX
} from './render-3d-shaders';
import type { GraphRenderer, Highlight, RendererFactory } from './renderer';

const FOV = 50;
/** A point's sprite spans this many times its `nodeRadius`, in world units. */
const STAR_SCALE = 1.2;
const HUB_SCALE = 1.2;
/** Sprite size bounds, CSS px. */
const MIN_STAR_PX = 5;
const MAX_STAR_PX = 58;
/** Hubs are quieter marks: their ring stops growing here, CSS px. */
const MAX_HUB_PX = 15;
/** Share of a sprite's size that counts as the star when picking (the halo does not). */
const PICK_SHARE = 0.31;
/** Share of the pick radius a label keeps clear: the visible core, not the reach. */
const LABEL_CLEAR = 0.6;
const DIM_INTENSITY = 0.15;
const REST_LINE_ALPHA = 0.18;
const LIT_LINE_ALPHA = 0.7;
const LIGHT_REST_LINE_ALPHA = 0.24;
const LIGHT_LIT_LINE_ALPHA = 0.85;
const RING_PX = 24;
const BACKDROP_COUNT = 600;
const BACKDROP_RADIUS = 1800;
const BACKDROP_ALPHA = 0.55;
const MIN_DISTANCE = 12;
const MAX_DISTANCE = 600;
/** How far `centreOn` puts the camera from the star. */
const COMFORT_DISTANCE = 70;
const CENTRE_MS = 400;
/** Idle turn: one revolution per three minutes, in radians per second. */
const AUTO_ROTATE_RAD_PER_S = (Math.PI * 2) / 180;
const MAX_LABELS = 24;
const LABEL_PX = 11;
const LABEL_PAD_X = 5;
const LABEL_PLATE = 78;
const CLICK_SLOP_PX = 4;
const CLICK_MS = 500;
const DOUBLE_CLICK_MS = 400;

type Centring = { fromT: Vector3; fromC: Vector3; toT: Vector3; toC: Vector3; start: number };

const reducedMotionQuery = () =>
	typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** Resolves any CSS colour to sRGB, through the browser when `parseColour` cannot. */
function colourResolver(): (css: string) => RGB {
	const cache = new Map<string, RGB>();
	let ctx: CanvasRenderingContext2D | null = null;
	return (css) => {
		const hit = cache.get(css);
		if (hit) return hit;
		let rgb = parseColour(css);
		if (!rgb) {
			ctx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
			rgb = [0.5, 0.5, 0.5];
			if (ctx) {
				ctx.clearRect(0, 0, 1, 1);
				ctx.fillStyle = css;
				ctx.fillRect(0, 0, 1, 1);
				const d = ctx.getImageData(0, 0, 1, 1).data;
				rgb = [d[0] / 255, d[1] / 255, d[2] / 255];
			}
		}
		cache.set(css, rgb);
		return rgb;
	};
}

function attribute(array: Float32Array, size: number): BufferAttribute {
	const a = new BufferAttribute(array, size);
	a.setUsage(DynamicDrawUsage);
	return a;
}

export const create3DRenderer: RendererFactory = (host, initialTheme, events) => {
	let theme = initialTheme;
	const resolve = colourResolver();
	let light = false;
	let highlight: Highlight = { selected: new Set(), hover: null, lit: null };
	const motion = reducedMotionQuery();
	const reducedMotion = () => motion?.matches ?? false;

	// ── Point buffers ────────────────────────────────────────────────
	let ids: string[] = [];
	let indexOf = new Map<string, number>();
	let count = 0;
	let capacity = 0;
	let positions = new Float32Array(0);
	let colours = new Float32Array(0);
	let sizes = new Float32Array(0);
	let bright = new Float32Array(0);
	let dims = new Float32Array(0);
	let hubs = new Float32Array(0);
	let screen = new Float32Array(0);
	let radii = new Float32Array(0);
	let tiers = new Uint8Array(0);
	let litFlags = new Uint8Array(0);
	let seedFlags = new Uint8Array(0);
	const texts: string[] = [];
	let textWidths = new Float32Array(0);
	let projectionStale = true;

	// ── Edge buffers ─────────────────────────────────────────────────
	let edgeCount = 0;
	let edgeCapacity = 0;
	let edgeFrom = new Int32Array(0);
	let edgeTo = new Int32Array(0);
	let edgeKind = new Uint8Array(0);
	let edgeEligible = new Uint8Array(0);
	let edgeScore = new Float32Array(0);
	let rest: Int32Array = new Int32Array(0);
	let lineCapacity = 0;
	let linePositions = new Float32Array(0);
	let lineColours = new Float32Array(0);
	let ringCapacity = 0;
	let ringPositions = new Float32Array(0);

	// ── Scene ────────────────────────────────────────────────────────
	const canvas = document.createElement('canvas');
	canvas.setAttribute('aria-hidden', 'true');
	canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
	const restorePosition = host.style.position;
	if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
	host.appendChild(canvas);

	const overlay = document.createElement('div');
	overlay.setAttribute('aria-hidden', 'true');
	overlay.style.cssText =
		'position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict;';
	host.appendChild(overlay);
	const labelEls: HTMLSpanElement[] = [];
	for (let i = 0; i < MAX_LABELS; i++) {
		const el = document.createElement('span');
		el.style.cssText = `position:absolute;left:0;top:0;display:none;white-space:nowrap;font-size:${LABEL_PX}px;line-height:${LABEL_PX + 3}px;padding:0 ${LABEL_PAD_X}px;border-radius:3px;will-change:transform;`;
		overlay.appendChild(el);
		labelEls.push(el);
	}
	const measure = document.createElement('canvas').getContext('2d');

	const renderer = new WebGLRenderer({
		canvas,
		antialias: false,
		alpha: false,
		powerPreference: 'high-performance'
	});
	const scene = new Scene();
	const camera = new PerspectiveCamera(FOV, 1, 0.5, BACKDROP_RADIUS * 3);
	camera.position.set(0, 0, 300);

	const starMaterial = new ShaderMaterial({
		vertexShader: STAR_VERTEX,
		fragmentShader: STAR_FRAGMENT,
		uniforms: {
			uPxPerUnit: { value: 1 },
			uMinPx: { value: MIN_STAR_PX },
			uMaxPx: { value: MAX_STAR_PX },
			uHubMaxPx: { value: MAX_HUB_PX },
			uLight: { value: 0 },
			uHub: { value: new Color() }
		},
		transparent: true,
		depthTest: false,
		depthWrite: false
	});
	let starGeometry = new BufferGeometry();
	const stars = new Points(starGeometry, starMaterial);
	stars.frustumCulled = false;
	stars.renderOrder = 2;

	const lineMaterial = new ShaderMaterial({
		vertexShader: LINE_VERTEX,
		fragmentShader: LINE_FRAGMENT,
		transparent: true,
		depthTest: false,
		depthWrite: false
	});
	let lineGeometry = new BufferGeometry();
	const lines = new LineSegments(lineGeometry, lineMaterial);
	lines.frustumCulled = false;
	lines.renderOrder = 1;

	const ringMaterial = new ShaderMaterial({
		vertexShader: RING_VERTEX,
		fragmentShader: RING_FRAGMENT,
		uniforms: { uPx: { value: RING_PX }, uColour: { value: new Color() } },
		transparent: true,
		depthTest: false,
		depthWrite: false,
		blending: NormalBlending
	});
	let ringGeometry = new BufferGeometry();
	const rings = new Points(ringGeometry, ringMaterial);
	rings.frustumCulled = false;
	rings.renderOrder = 3;

	const backdropMaterial = new ShaderMaterial({
		vertexShader: BACKDROP_VERTEX,
		fragmentShader: BACKDROP_FRAGMENT,
		uniforms: {
			uPixelRatio: { value: 1 },
			uColour: { value: new Color() },
			uAlpha: { value: BACKDROP_ALPHA }
		},
		transparent: true,
		depthTest: false,
		depthWrite: false,
		blending: AdditiveBlending
	});
	const backdropGeometry = buildBackdrop();
	const backdrop = new Points(backdropGeometry, backdropMaterial);
	backdrop.frustumCulled = false;
	backdrop.renderOrder = 0;

	scene.add(backdrop, lines, stars, rings);

	/** 600 points on a far shell, size and brightness varied by hash: the same sky every time. */
	function buildBackdrop(): BufferGeometry {
		const pos = new Float32Array(BACKDROP_COUNT * 3);
		const size = new Float32Array(BACKDROP_COUNT);
		const glow = new Float32Array(BACKDROP_COUNT);
		for (let i = 0; i < BACKDROP_COUNT; i++) {
			const u = mix32(i * 3 + 1) / 0x100000000;
			const v = mix32(i * 3 + 2) / 0x100000000;
			const w = mix32(i * 3 + 3) / 0x100000000;
			const y = 1 - 2 * u;
			const r = Math.sqrt(1 - y * y);
			const a = v * Math.PI * 2;
			pos[i * 3] = Math.cos(a) * r * BACKDROP_RADIUS;
			pos[i * 3 + 1] = y * BACKDROP_RADIUS;
			pos[i * 3 + 2] = Math.sin(a) * r * BACKDROP_RADIUS;
			// Mostly tiny and dim, a few a touch larger.
			size[i] = 1.8 + w * w * 2.6;
			glow[i] = 0.25 + 0.75 * (mix32(i * 3 + 4) / 0x100000000);
		}
		const g = new BufferGeometry();
		g.setAttribute('position', new BufferAttribute(pos, 3));
		g.setAttribute('aSize', new BufferAttribute(size, 1));
		g.setAttribute('aBright', new BufferAttribute(glow, 1));
		return g;
	}

	const controls = new OrbitControls(camera, canvas);
	controls.enableDamping = true;
	controls.dampingFactor = 0.08;
	controls.rotateSpeed = 0.6;
	controls.zoomSpeed = 0.8;
	controls.minDistance = MIN_DISTANCE;
	controls.maxDistance = MAX_DISTANCE;

	// ── Loop ─────────────────────────────────────────────────────────
	let width = 0;
	let height = 0;
	let dpr = 1;
	let frame = 0;
	let inFrame = false;
	let dirty = false;
	let destroyed = false;
	let contextLost = false;
	let draws = 0;
	let lastFrame = 0;
	let rotating = false;
	let dragging = false;
	let labelsStale = false;
	/** The camera moved since labels were last ranked. */
	let settling = false;
	let labelsShown = false;
	let centring: Centring | null = null;
	let pendingHover: { x: number; y: number } | null = null;
	let hoverID: string | null = null;
	let idleTimer: ReturnType<typeof setTimeout> | null = null;
	let lastActivity = performance.now();
	const viewProjection = new Matrix4();

	function schedule(): void {
		if (frame !== 0 || inFrame || destroyed || contextLost || document.hidden) return;
		frame = requestAnimationFrame(onFrame);
	}

	function invalidate(): void {
		dirty = true;
		schedule();
	}

	function onFrame(now: number): void {
		frame = 0;
		inFrame = true;
		const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 1 / 60;
		lastFrame = now;
		if (rotating && (reducedMotion() || highlight.selected.size > 0)) stopRotating();
		if (centring) stepCentring(now);
		if (rotating) turn(dt);
		const moved = controls.update();
		if (moved) projectionStale = true;
		if (pendingHover) resolveHover(pendingHover);
		if (dirty || moved) draw();
		if (moved) settling = true;
		if (!dragging && !centring) {
			// Re-rank once the camera stops; until then move the labels with it.
			if (labelsStale || (settling && !moved)) layoutLabels();
			else if (moved) followLabels();
			if (!moved) settling = false;
		}
		inFrame = false;
		if (moved || centring || rotating || pendingHover || dirty) schedule();
		else lastFrame = 0;
	}

	function draw(): void {
		dirty = false;
		renderer.render(scene, camera);
		draws++;
		host.dataset.draws = String(draws);
	}

	function onVisibility(): void {
		if (document.hidden) {
			cancelAnimationFrame(frame);
			frame = 0;
			clearIdle();
		} else {
			armIdle();
			if (rotating || centring || dirty || pendingHover || labelsStale) schedule();
		}
	}

	// ── Auto-rotate ──────────────────────────────────────────────────
	function clearIdle(): void {
		if (idleTimer !== null) clearTimeout(idleTimer);
		idleTimer = null;
	}

	function armIdle(): void {
		clearIdle();
		if (destroyed) return;
		const wait = Math.max(0, AUTO_ROTATE_IDLE_MS - (performance.now() - lastActivity));
		idleTimer = setTimeout(onIdle, wait + 16);
	}

	function onIdle(): void {
		idleTimer = null;
		const ok = autoRotateAllowed({
			selected: highlight.selected.size,
			idleMs: performance.now() - lastActivity,
			hidden: document.hidden,
			reducedMotion: reducedMotion(),
			pressing: dragging || press !== null
		});
		if (!ok || count === 0 || rotating) return;
		rotating = true;
		schedule();
	}

	function stopRotating(): void {
		if (!rotating) return;
		rotating = false;
		labelsStale = true;
		schedule();
	}

	/**
	 * The idle turn moves the camera itself rather than through OrbitControls'
	 * autoRotate, whose damping would carry the turn on for a second after the
	 * user touches the view; this way it stops on the frame they do.
	 */
	const up = new Vector3(0, 1, 0);
	const offset = new Vector3();
	function turn(dt: number): void {
		offset
			.subVectors(camera.position, controls.target)
			.applyAxisAngle(up, AUTO_ROTATE_RAD_PER_S * dt);
		camera.position.copy(controls.target).add(offset);
	}

	function noteActivity(): void {
		lastActivity = performance.now();
		stopRotating();
		armIdle();
	}

	// ── Colours and theme ────────────────────────────────────────────
	let linkRGB: RGB[] = [];

	function applyTheme(): void {
		const bg = resolve(theme.background);
		light = isLightBackground(bg);
		renderer.setClearColor(new Color().setRGB(bg[0], bg[1], bg[2], SRGBColorSpace), 1);
		linkRGB = LINK_KINDS.map((k) => resolve(theme.link[k]));
		const blending: Blending = light ? NormalBlending : AdditiveBlending;
		starMaterial.blending = blending;
		lineMaterial.blending = blending;
		starMaterial.uniforms.uLight.value = light ? 1 : 0;
		(starMaterial.uniforms.uHub.value as Color).setRGB(...resolve(theme.hub));
		(ringMaterial.uniforms.uColour.value as Color).setRGB(...resolve(theme.highlight));
		(backdropMaterial.uniforms.uColour.value as Color).setRGB(...resolve(theme.label));
		backdrop.visible = !light;
		overlay.style.fontFamily = theme.font;
		const plate = `color-mix(in srgb, ${theme.background} ${LABEL_PLATE}%, transparent)`;
		for (const el of labelEls) {
			el.style.color = theme.label;
			el.style.background = plate;
		}
	}

	// ── Data ─────────────────────────────────────────────────────────
	function ensureCapacity(n: number): void {
		const next = growCapacity(capacity, n);
		if (next === capacity) return;
		// `setData` has copied out any positions it reuses before calling this.
		positions = new Float32Array(next * 3);
		colours = new Float32Array(next * 3);
		sizes = new Float32Array(next);
		bright = new Float32Array(next);
		dims = new Float32Array(next).fill(1);
		hubs = new Float32Array(next);
		screen = new Float32Array(next * 3);
		radii = new Float32Array(next);
		tiers = new Uint8Array(next);
		litFlags = new Uint8Array(next);
		seedFlags = new Uint8Array(next);
		textWidths = new Float32Array(next).fill(-1);
		capacity = next;
		// New arrays need new GPU buffers: swap the geometry, free the old one.
		const g = new BufferGeometry();
		g.setAttribute('position', attribute(positions, 3));
		g.setAttribute('aColour', attribute(colours, 3));
		g.setAttribute('aSize', attribute(sizes, 1));
		g.setAttribute('aBright', attribute(bright, 1));
		g.setAttribute('aDim', attribute(dims, 1));
		g.setAttribute('aHub', attribute(hubs, 1));
		starGeometry.dispose();
		starGeometry = g;
		stars.geometry = g;
	}

	function ensureEdgeCapacity(n: number): void {
		const next = growCapacity(edgeCapacity, n);
		if (next === edgeCapacity) return;
		edgeFrom = new Int32Array(next);
		edgeTo = new Int32Array(next);
		edgeKind = new Uint8Array(next);
		edgeEligible = new Uint8Array(next);
		edgeScore = new Float32Array(next);
		edgeCapacity = next;
	}

	function ensureLineCapacity(n: number): void {
		const next = growCapacity(lineCapacity, n);
		if (next === lineCapacity) return;
		linePositions = new Float32Array(next * 6);
		lineColours = new Float32Array(next * 8);
		lineCapacity = next;
		const g = new BufferGeometry();
		g.setAttribute('position', attribute(linePositions, 3));
		g.setAttribute('aColour', attribute(lineColours, 4));
		lineGeometry.dispose();
		lineGeometry = g;
		lines.geometry = g;
	}

	function ensureRingCapacity(n: number): void {
		const next = growCapacity(ringCapacity, n, 16);
		if (next === ringCapacity) return;
		ringPositions = new Float32Array(next * 3);
		ringCapacity = next;
		const g = new BufferGeometry();
		g.setAttribute('position', attribute(ringPositions, 3));
		ringGeometry.dispose();
		ringGeometry = g;
		rings.geometry = g;
	}

	const kindIndex = new Map<LinkKind, number>(LINK_KINDS.map((k, i) => [k, i]));

	function setData(graph: VisibleGraph, colourOf: (n: BrainNode) => string): void {
		const n = graph.nodes.length;
		const sameSet = n === count && graph.nodes.every((node) => indexOf.has(node.id));
		const fresh = isFreshGraph(
			graph.nodes.map((node) => node.id),
			(id) => indexOf.has(id)
		);
		// Positions are recomputed when the set of points changes, and reused
		// (re-ordered if need be) when only colours or labels did.
		let layout: Map<string, [number, number, number]> | null = null;
		let previous: Float32Array | null = null;
		const previousIndex = indexOf;
		if (sameSet) previous = positions.slice(0, count * 3);
		else layout = constellationPositions(graph);

		ensureCapacity(n);
		const nextIndex = new Map<string, number>();
		ids = new Array(n);
		texts.length = n;
		for (let i = 0; i < n; i++) {
			const node = graph.nodes[i];
			ids[i] = node.id;
			nextIndex.set(node.id, i);
			if (previous) {
				const j = previousIndex.get(node.id) as number;
				positions[i * 3] = previous[j * 3];
				positions[i * 3 + 1] = previous[j * 3 + 1];
				positions[i * 3 + 2] = previous[j * 3 + 2];
			} else {
				const p = (layout as Map<string, [number, number, number]>).get(node.id) ?? [0, 0, 0];
				positions[i * 3] = p[0];
				positions[i * 3 + 1] = p[1];
				positions[i * 3 + 2] = p[2];
			}
			const rgb = resolve(colourOf(node));
			colours[i * 3] = rgb[0];
			colours[i * 3 + 1] = rgb[1];
			colours[i * 3 + 2] = rgb[2];
			const hub = isHub(node);
			hubs[i] = hub ? 1 : 0;
			sizes[i] = nodeRadius(node) * (hub ? HUB_SCALE : STAR_SCALE);
			bright[i] = hub ? 0.7 : starBrightness(node.id, node.weight);
			const text = truncateLabel(node.label);
			if (texts[i] !== text) {
				texts[i] = text;
				textWidths[i] = -1;
			}
		}
		indexOf = nextIndex;
		count = n;

		edgeCount = 0;
		ensureEdgeCapacity(graph.edges.length);
		for (const e of graph.edges) {
			const a = nextIndex.get(e.from);
			const b = nextIndex.get(e.to);
			if (a === undefined || b === undefined || a === b) continue;
			const k = edgeCount++;
			edgeFrom[k] = a;
			edgeTo[k] = b;
			edgeKind[k] = kindIndex.get(e.kind) ?? 0;
			edgeEligible[k] = e.kind === 'link' || e.kind === 'similar' ? 1 : 0;
			edgeScore[k] = graph.nodes[a].weight + graph.nodes[b].weight + (e.weight ?? 0);
		}
		rest = restingEdges(edgeEligible.subarray(0, edgeCount), edgeScore.subarray(0, edgeCount));

		for (const name of ['position', 'aColour', 'aSize', 'aBright', 'aHub'])
			(starGeometry.getAttribute(name) as BufferAttribute).needsUpdate = true;
		starGeometry.setDrawRange(0, count);
		projectionStale = true;
		if (fresh) fitCamera();
		if (count === 0) stopRotating();
		applyHighlight();
	}

	/**
	 * Frames the constellation from the current viewing direction: the centroid
	 * in the middle and the bulk of the points (not a far outlier) filling the view.
	 */
	function fitCamera(): void {
		if (count === 0) return;
		const f = frameCloud(positions, count, FOV, camera.aspect);
		const dir = new Vector3().subVectors(camera.position, controls.target);
		if (dir.lengthSq() === 0) dir.set(0, 0, 1);
		dir.normalize();
		const distance = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE * 2, f.distance));
		controls.target.set(f.x, f.y, f.z);
		camera.position.set(f.x, f.y, f.z).addScaledVector(dir, distance);
		centring = null;
		controls.update();
		projectionStale = true;
	}

	// ── Highlight ────────────────────────────────────────────────────
	function applyHighlight(): void {
		const lit = highlight.lit;
		const selected = highlight.selected;
		for (let i = 0; i < count; i++) {
			const id = ids[i];
			const isLit = lit === null || lit.has(id);
			const isSeed = selected.has(id) || highlight.hover === id;
			dims[i] = isLit ? 1 : DIM_INTENSITY;
			litFlags[i] = lit !== null && isLit ? 1 : 0;
			seedFlags[i] = isSeed ? 1 : 0;
			tiers[i] = isSeed
				? TIER_SELECTED
				: lit === null
					? TIER_OTHER
					: isLit
						? TIER_LIT
						: TIER_HIDDEN;
		}
		const dimAttr = starGeometry.getAttribute('aDim') as BufferAttribute | undefined;
		if (dimAttr) dimAttr.needsUpdate = true;
		writeLines();
		writeRings();
		labelsStale = true;
		invalidate();
	}

	function writeLines(): void {
		const lit = highlight.lit;
		const pick = constellationEdges(
			edgeFrom,
			edgeTo,
			rest,
			lit ? litFlags : null,
			lit ? seedFlags : null,
			edgeCount
		);
		const n = pick.indices.length;
		ensureLineCapacity(n);
		const alpha = pick.lit
			? light
				? LIGHT_LIT_LINE_ALPHA
				: LIT_LINE_ALPHA
			: light
				? LIGHT_REST_LINE_ALPHA
				: REST_LINE_ALPHA;
		for (let s = 0; s < n; s++) {
			const e = pick.indices[s];
			const a = edgeFrom[e];
			const b = edgeTo[e];
			const o = s * 6;
			linePositions[o] = positions[a * 3];
			linePositions[o + 1] = positions[a * 3 + 1];
			linePositions[o + 2] = positions[a * 3 + 2];
			linePositions[o + 3] = positions[b * 3];
			linePositions[o + 4] = positions[b * 3 + 1];
			linePositions[o + 5] = positions[b * 3 + 2];
			const rgb = linkRGB[edgeKind[e]] ?? linkRGB[0];
			const c = s * 8;
			for (let v = 0; v < 2; v++) {
				lineColours[c + v * 4] = rgb[0];
				lineColours[c + v * 4 + 1] = rgb[1];
				lineColours[c + v * 4 + 2] = rgb[2];
				lineColours[c + v * 4 + 3] = alpha;
			}
		}
		(lineGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
		(lineGeometry.getAttribute('aColour') as BufferAttribute).needsUpdate = true;
		lineGeometry.setDrawRange(0, n * 2);
	}

	function writeRings(): void {
		ensureRingCapacity(highlight.selected.size);
		let n = 0;
		for (const id of highlight.selected) {
			const i = indexOf.get(id);
			if (i === undefined) continue;
			ringPositions[n * 3] = positions[i * 3];
			ringPositions[n * 3 + 1] = positions[i * 3 + 1];
			ringPositions[n * 3 + 2] = positions[i * 3 + 2];
			n++;
		}
		(ringGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
		ringGeometry.setDrawRange(0, n);
	}

	// ── Projection, picking, labels ──────────────────────────────────
	function pxPerUnit(): number {
		return height / (2 * Math.tan(((FOV / 2) * Math.PI) / 180));
	}

	function project(): void {
		if (!projectionStale) return;
		projectionStale = false;
		camera.updateMatrixWorld();
		viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		projectPoints(screen, positions, count, viewProjection.elements, width, height);
		const k = pxPerUnit();
		for (let i = 0; i < count; i++) {
			// A hub's ring is the mark itself; a star's core is about a third of its sprite.
			const top = hubs[i] ? MAX_HUB_PX : MAX_STAR_PX;
			const share = hubs[i] ? 0.5 : PICK_SHARE;
			radii[i] = starPixelSize(sizes[i], screen[i * 3 + 2], k, MIN_STAR_PX, top) * share;
		}
	}

	function pointAt(x: number, y: number): string | null {
		if (count === 0) return null;
		project();
		const i = pickStar(screen, radii, count, x, y);
		return i < 0 ? null : ids[i];
	}

	function resolveHover(at: { x: number; y: number }): void {
		pendingHover = null;
		const id = pointAt(at.x, at.y);
		if (id === hoverID) return;
		hoverID = id;
		canvas.style.cursor = id ? 'pointer' : '';
		events.onHover(id);
	}

	const boxes = new LabelBoxes();
	const spots: LabelSpot[] = [];
	const ranked: number[] = [];
	/** Per shown label: the point and the label's offset from it, for following a slow turn. */
	const labelPoint = new Int32Array(MAX_LABELS);
	const labelDX = new Float32Array(MAX_LABELS);
	const labelDY = new Float32Array(MAX_LABELS);
	let labelCount = 0;

	function textWidth(i: number): number {
		if (textWidths[i] < 0) {
			if (measure) measure.font = `${LABEL_PX}px ${theme.font}`;
			textWidths[i] = measure ? measure.measureText(texts[i]).width : texts[i].length * 6;
		}
		return textWidths[i];
	}

	function hideLabels(): void {
		if (!labelsShown) return;
		labelsShown = false;
		for (let i = 0; i < labelCount; i++) labelEls[i].style.display = 'none';
		labelCount = 0;
	}

	/** Chooses and places up to 24 labels: selected first, then lit, then nearest. */
	function layoutLabels(): void {
		labelsStale = false;
		hideLabels();
		if (count === 0 || width === 0) return;
		project();
		rankLabels(screen, tiers, count, width, height, ranked);
		boxes.clear();
		let placed = 0;
		for (let r = 0; r < ranked.length && placed < MAX_LABELS; r++) {
			const i = ranked[r];
			const cx = screen[i * 3];
			const cy = screen[i * 3 + 1];
			const seed = tiers[i] === TIER_SELECTED;
			const reach = Math.max(radii[i] * LABEL_CLEAR, seed ? RING_PX / 2 : 0) + 2;
			// The label box is the plate: text plus padding either side.
			labelSpotsInto(spots, cx, cy, reach, textWidth(i) + LABEL_PAD_X * 2 - 4, LABEL_PX);
			const at = placeLabel(boxes, spots, seed, 3);
			if (!at) continue;
			const el = labelEls[placed];
			el.textContent = texts[i];
			el.style.fontWeight = seed ? '600' : '';
			el.style.transform = `translate(${Math.round(at.x0)}px,${Math.round(at.y0)}px)`;
			el.style.display = '';
			labelPoint[placed] = i;
			labelDX[placed] = at.x0 - cx;
			labelDY[placed] = at.y0 - cy;
			placed++;
		}
		labelCount = placed;
		labelsShown = placed > 0;
	}

	/** During the idle turn: the same labels, moved with their points. */
	function followLabels(): void {
		if (!labelsShown) return;
		project();
		for (let l = 0; l < labelCount; l++) {
			const i = labelPoint[l];
			const x = screen[i * 3];
			const y = screen[i * 3 + 1];
			const el = labelEls[l];
			if (!Number.isFinite(x)) {
				el.style.display = 'none';
				continue;
			}
			el.style.display = '';
			el.style.transform = `translate(${Math.round(x + labelDX[l])}px,${Math.round(y + labelDY[l])}px)`;
		}
	}

	// ── Input ────────────────────────────────────────────────────────
	type Press = { pointerId: number; x: number; y: number; t: number; moved: boolean };
	let press: Press | null = null;
	let lastClick: { id: string; t: number } | null = null;
	const pointers = new Set<number>();

	function onControlsStart(): void {
		dragging = true;
		centring = null;
		noteActivity();
	}

	function onControlsChange(): void {
		projectionStale = true;
		// Labels hide while the user drags or the camera eases to a star; the
		// damped glide after a drag and the idle turn carry them along instead.
		if (dragging || centring) {
			hideLabels();
			labelsStale = true;
		}
		if (!inFrame) invalidate();
	}

	function onControlsEnd(): void {
		dragging = false;
		labelsStale = true;
		schedule();
	}

	function onPointerDown(e: PointerEvent): void {
		noteActivity();
		pointers.add(e.pointerId);
		if (pointers.size > 1 || e.button !== 0) {
			press = null;
			return;
		}
		press = {
			pointerId: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			t: performance.now(),
			moved: false
		};
	}

	function onPointerMove(e: PointerEvent): void {
		noteActivity();
		if (press && e.pointerId === press.pointerId) {
			if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK_SLOP_PX)
				press.moved = true;
			return;
		}
		if (pointers.size > 0) return;
		pendingHover = { x: e.offsetX, y: e.offsetY };
		schedule();
	}

	function onPointerUp(e: PointerEvent): void {
		pointers.delete(e.pointerId);
		if (!press || e.pointerId !== press.pointerId) return;
		const done = press;
		press = null;
		const now = performance.now();
		const still =
			!done.moved && Math.hypot(e.clientX - done.x, e.clientY - done.y) <= CLICK_SLOP_PX;
		if (!still || now - done.t > CLICK_MS) return;
		const rect = canvas.getBoundingClientRect();
		const id = pointAt(e.clientX - rect.left, e.clientY - rect.top);
		if (!id) {
			lastClick = null;
			events.onBackgroundClick();
			return;
		}
		if (lastClick && lastClick.id === id && now - lastClick.t <= DOUBLE_CLICK_MS) {
			lastClick = null;
			events.onNodeOpen(id);
			return;
		}
		lastClick = { id, t: now };
		events.onNodeClick(id, e.shiftKey || e.metaKey || e.ctrlKey);
	}

	function onPointerCancel(e: PointerEvent): void {
		pointers.delete(e.pointerId);
		if (press?.pointerId === e.pointerId) press = null;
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

	function onWheel(): void {
		noteActivity();
	}

	function onContextLost(e: Event): void {
		e.preventDefault();
		contextLost = true;
		cancelAnimationFrame(frame);
		frame = 0;
	}

	function onContextRestored(): void {
		contextLost = false;
		// three re-creates its GL state on restore; mark every buffer and
		// program for upload so the next frame rebuilds them.
		for (const g of [starGeometry, lineGeometry, ringGeometry, backdropGeometry]) {
			for (const name of Object.keys(g.attributes))
				(g.getAttribute(name) as BufferAttribute).needsUpdate = true;
		}
		for (const m of [starMaterial, lineMaterial, ringMaterial, backdropMaterial])
			m.needsUpdate = true;
		// The restore also resets three's clear colour to black.
		applyTheme();
		projectionStale = true;
		labelsStale = true;
		invalidate();
	}

	controls.addEventListener('start', onControlsStart);
	controls.addEventListener('change', onControlsChange);
	controls.addEventListener('end', onControlsEnd);
	canvas.addEventListener('pointerdown', onPointerDown);
	canvas.addEventListener('pointermove', onPointerMove);
	canvas.addEventListener('pointerup', onPointerUp);
	canvas.addEventListener('pointercancel', onPointerCancel);
	canvas.addEventListener('pointerleave', onPointerLeave);
	canvas.addEventListener('wheel', onWheel, { passive: true });
	canvas.addEventListener('webglcontextlost', onContextLost);
	canvas.addEventListener('webglcontextrestored', onContextRestored);
	document.addEventListener('visibilitychange', onVisibility);

	// ── View ─────────────────────────────────────────────────────────
	function stepCentring(now: number): void {
		if (!centring) return;
		const { fromT, fromC, toT, toC, start } = centring;
		const t = Math.min(1, (now - start) / CENTRE_MS);
		const e = easeInOutCubic(t);
		controls.target.lerpVectors(fromT, toT, e);
		camera.position.lerpVectors(fromC, toC, e);
		if (t >= 1) {
			centring = null;
			labelsStale = true;
		}
	}

	function centreOn(id: string): void {
		const i = indexOf.get(id);
		if (i === undefined) return;
		const toT = new Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
		const dir = new Vector3().subVectors(camera.position, controls.target);
		if (dir.lengthSq() === 0) dir.set(0, 0, 1);
		dir.normalize();
		const toC = toT.clone().addScaledVector(dir, COMFORT_DISTANCE);
		stopRotating();
		if (reducedMotion()) {
			centring = null;
			controls.target.copy(toT);
			camera.position.copy(toC);
			controls.update();
			projectionStale = true;
			labelsStale = true;
			invalidate();
			return;
		}
		centring = {
			fromT: controls.target.clone(),
			fromC: camera.position.clone(),
			toT,
			toC,
			start: performance.now()
		};
		hideLabels();
		schedule();
	}

	function resize(): void {
		if (destroyed) return;
		const w = host.clientWidth;
		const h = host.clientHeight;
		const ratio = Math.min(MAX_DPR, window.devicePixelRatio || 1);
		if (w === 0 || h === 0 || (w === width && h === height && ratio === dpr)) return;
		width = w;
		height = h;
		dpr = ratio;
		renderer.setPixelRatio(ratio);
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		starMaterial.uniforms.uPxPerUnit.value = pxPerUnit() * ratio;
		starMaterial.uniforms.uMinPx.value = MIN_STAR_PX * ratio;
		starMaterial.uniforms.uMaxPx.value = MAX_STAR_PX * ratio;
		starMaterial.uniforms.uHubMaxPx.value = MAX_HUB_PX * ratio;
		ringMaterial.uniforms.uPx.value = RING_PX * ratio;
		backdropMaterial.uniforms.uPixelRatio.value = ratio;
		projectionStale = true;
		labelsStale = true;
		// Resizing cleared the drawing buffer: draw now so a blank frame never
		// reaches the screen, as the 2D renderer does.
		if (!document.hidden && !inFrame && !contextLost) {
			draw();
			if (!dragging) layoutLabels();
		} else invalidate();
	}

	const observer = new ResizeObserver(() => resize());
	observer.observe(host);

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

	applyTheme();
	ensureCapacity(0);
	ensureLineCapacity(0);
	ensureRingCapacity(0);
	watchPixelRatio();
	resize();
	armIdle();

	const api: GraphRenderer = {
		setData,
		setHighlight(h) {
			highlight = h;
			if (h.selected.size > 0) stopRotating();
			else armIdle();
			applyHighlight();
		},
		setTheme(next) {
			if (next.font !== theme.font) textWidths.fill(-1);
			theme = next;
			applyTheme();
			writeLines();
			labelsStale = true;
			invalidate();
		},
		centreOn,
		positionOf(id) {
			const i = indexOf.get(id);
			if (i === undefined) return null;
			camera.updateMatrixWorld();
			return viewPlanePosition(
				positions[i * 3],
				positions[i * 3 + 1],
				positions[i * 3 + 2],
				camera.matrixWorldInverse.elements
			);
		},
		resize,
		destroy() {
			if (destroyed) return;
			destroyed = true;
			cancelAnimationFrame(frame);
			frame = 0;
			clearIdle();
			observer.disconnect();
			dprQuery?.removeEventListener('change', onPixelRatio);
			dprQuery = null;
			document.removeEventListener('visibilitychange', onVisibility);
			controls.removeEventListener('start', onControlsStart);
			controls.removeEventListener('change', onControlsChange);
			controls.removeEventListener('end', onControlsEnd);
			controls.dispose();
			canvas.removeEventListener('pointerdown', onPointerDown);
			canvas.removeEventListener('pointermove', onPointerMove);
			canvas.removeEventListener('pointerup', onPointerUp);
			canvas.removeEventListener('pointercancel', onPointerCancel);
			canvas.removeEventListener('pointerleave', onPointerLeave);
			canvas.removeEventListener('wheel', onWheel);
			canvas.removeEventListener('webglcontextlost', onContextLost);
			canvas.removeEventListener('webglcontextrestored', onContextRestored);
			for (const g of [starGeometry, lineGeometry, ringGeometry, backdropGeometry]) g.dispose();
			for (const m of [starMaterial, lineMaterial, ringMaterial, backdropMaterial]) m.dispose();
			scene.clear();
			renderer.dispose();
			renderer.forceContextLoss();
			overlay.remove();
			canvas.remove();
			host.style.position = restorePosition;
			delete host.dataset.draws;
		}
	};
	return api;
};
