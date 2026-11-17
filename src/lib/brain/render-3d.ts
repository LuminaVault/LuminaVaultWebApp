// The 3D "Constellation" view: a night sky of soft points with faint lines
// between related ones. One `Points` for every note, memory and hub, one
// `LineSegments` for the constellation lines, one `Points` for selection rings
// and one for the far sky. No meshes per point, no post-processing. Frames are
// drawn only when something changes, or while the idle auto-rotate (paced at
// most 30 draws a second, for at most 90 s) or a `centreOn` ease runs; an idle
// scene draws nothing.
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Color,
	CustomBlending,
	DynamicDrawUsage,
	LineSegments,
	Matrix4,
	NormalBlending,
	OneFactor,
	OneMinusSrcColorFactor,
	PerspectiveCamera,
	Points,
	Scene,
	ShaderMaterial,
	SRGBColorSpace,
	Vector3,
	WebGLRenderer
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LINK_KINDS, type BrainNode, type LinkKind } from './brain-api';
import { ConstellationMemory } from './constellation-layout';
import { mix32 } from './id-hash';
import { isHub, type VisibleGraph } from './graph-model';
import { nodeRadius, truncateLabel } from './render-2d-helpers';
import {
	autoRotateAllowed,
	automaticFit,
	AUTO_ROTATE_IDLE_MS,
	AUTO_ROTATE_MAX_MS,
	constellationEdges,
	controlsChangeEvent,
	COVER_CHECK_MS,
	depthOrder,
	easeInOutCubic,
	frameCloud,
	growCapacity,
	idleTurnContinues,
	isLightBackground,
	MAX_DISTANCE,
	MAX_DPR,
	nextCameraAutoView,
	parseColour,
	pickStar,
	pointSizeLimits,
	projectPoints,
	restingEdges,
	starBrightness,
	starPixelSize,
	turnFrameDue,
	TIER_HIDDEN,
	TIER_LIT,
	TIER_OTHER,
	TIER_SELECTED,
	viewPlanePosition,
	type RGB
} from './render-3d-helpers';
import { StarLabels } from './render-3d-labels';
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
import type {
	GraphRenderer,
	GraphTheme,
	Highlight,
	RendererEvents,
	RendererFactory
} from './renderer';

const FOV = 50;
/** A point's sprite spans this many times its `nodeRadius`, in world units. */
const STAR_SCALE = 1.2;
const HUB_SCALE = 1.2;
const SMALL_BOOST = 1.7;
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
/**
 * Resting labels go to the heaviest points, but a hub's weight is its member
 * count and would claim most of them; discounted, notes and memories keep
 * the names while the busiest tags still get theirs.
 */
const HUB_LABEL_WEIGHT = 0.25;
const REST_LINE_ALPHA = 0.18;
const LIT_LINE_ALPHA = 0.7;
const LIGHT_REST_LINE_ALPHA = 0.14;
const LIGHT_LIT_LINE_ALPHA = 0.85;
const RING_PX = 24;
const BACKDROP_COUNT = 600;
const BACKDROP_RADIUS = 1800;
const BACKDROP_ALPHA = 0.55;
const MIN_DISTANCE = 12;
/** How far `centreOn` puts the camera from the star. */
const COMFORT_DISTANCE = 70;
const CENTRE_MS = 400;
/** Idle turn: one revolution per three minutes, in radians per second. */
const AUTO_ROTATE_RAD_PER_S = (Math.PI * 2) / 180;
/** While the idle turn runs, labels are re-chosen this often. */
const ROTATE_RERANK_MS = 2000;
/** A run of wheel or trackpad zoom events counts as one gesture until this quiet. */
const WHEEL_SETTLE_MS = 150;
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

/**
 * A small vault is laid out as widely as a large one, so its stars would look
 * lost; they grow up to `SMALL_BOOST` times as the count falls below 300.
 */
function smallGraphBoost(n: number): number {
	return Math.min(SMALL_BOOST, Math.max(1, Math.cbrt(300 / Math.max(1, n))));
}

function attribute(array: Float32Array, size: number): BufferAttribute {
	const a = new BufferAttribute(array, size);
	a.setUsage(DynamicDrawUsage);
	return a;
}

/** Timings a harness or test may shorten; the page uses `create3DRenderer` as it is. */
export type Constellation3DTiming = {
	/** How long the idle turn may run before it waits for pointer activity. */
	maxTurnMs?: number;
};

/** `create3DRenderer` with some of its timings replaced. */
export function create3DRendererWith(timing: Constellation3DTiming): RendererFactory {
	return (host, theme, events) => makeConstellation(host, theme, events, timing);
}

export const create3DRenderer: RendererFactory = create3DRendererWith({});

function makeConstellation(
	host: HTMLElement,
	initialTheme: GraphTheme,
	events: RendererEvents,
	timing: Constellation3DTiming
): GraphRenderer {
	const maxTurnMs = timing.maxTurnMs ?? AUTO_ROTATE_MAX_MS;
	// The WebGL context comes first, on a canvas not yet in the page: if it
	// cannot be had, the host is left exactly as it was and the error goes to
	// the page, which can stay on 2D.
	const canvas = document.createElement('canvas');
	canvas.setAttribute('aria-hidden', 'true');
	canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
	const renderer = new WebGLRenderer({
		canvas,
		antialias: false,
		alpha: false,
		powerPreference: 'high-performance'
	});
	// The largest point the driver draws, in device px: sprites are clamped to
	// it, and picking uses the same clamped sizes.
	const sizeRange = renderer
		.getContext()
		.getParameter(0x846d /* ALIASED_POINT_SIZE_RANGE */) as Float32Array | null;
	const maxPointSize = sizeRange ? sizeRange[1] : Number.NaN;
	let starPx = pointSizeLimits(1, maxPointSize, MIN_STAR_PX, MAX_STAR_PX, MAX_HUB_PX);

	let theme = initialTheme;
	const resolve = colourResolver();
	let light = false;
	let highlight: Highlight = { selected: new Set(), hover: null, lit: null };
	const motion = reducedMotionQuery();
	const reducedMotion = () => motion?.matches ?? false;
	const chart = new ConstellationMemory();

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
	/** Draw order: identity under additive blending, far to near under normal. */
	let order = new Uint32Array(0);
	let orderScratch = new Uint32Array(0);
	let screen = new Float32Array(0);
	let radii = new Float32Array(0);
	let weights = new Float32Array(0);
	let tiers = new Uint8Array(0);
	let litFlags = new Uint8Array(0);
	let seedFlags = new Uint8Array(0);
	const texts: string[] = [];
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
	const restorePosition = host.style.position;
	if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
	host.appendChild(canvas);
	const labels = new StarLabels(host, theme, LABEL_CLEAR, RING_PX);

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
	/** The draw count last written to `data-draws`. */
	let published = 0;
	let rotating = false;
	/** When the idle turn last stepped, and display frames since. */
	let lastTurnAt = 0;
	let turnFrames = 0;
	/** How long the idle turn has run since the last pointer activity. */
	let turnedMs = 0;
	/** At least half of the host is in the viewport (IntersectionObserver). */
	let inView = true;
	/** Nothing covered the canvas centre when last checked, and when. */
	let onTop = true;
	let lastCoverCheck = 0;
	let dragging = false;
	let labelsStale = false;
	/** The camera moved since labels were last ranked. */
	let settling = false;
	/** When labels were last chosen, for re-choosing them during the idle turn. */
	let lastRank = 0;
	/** Inside a run of wheel events: labels wait until it goes quiet. */
	let wheeling = false;
	let wheelTimer: ReturnType<typeof setTimeout> | null = null;
	/** The draw order needs re-sorting for normal blending once the camera stops. */
	let orderStale = false;
	/**
	 * The camera is where the automatic fit put it: the user has not orbited or
	 * zoomed and nothing called `centreOn` (`nextCameraAutoView`). While true,
	 * a resize refits.
	 */
	let autoView = true;
	/** The pointer gesture under way: where it started and whether it left the click slop. */
	let gestureX = 0;
	let gestureY = 0;
	let gestureMoved = false;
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
		if (rotating && (reducedMotion() || highlight.selected.size > 0)) stopRotating();
		if (rotating) {
			turnFrames++;
			// Nothing but the turn to draw: wait for its next paced step.
			const turnOnly = !dirty && !centring && !pendingHover && !dragging && !wheeling;
			if (turnOnly && !turnFrameDue(turnFrames, now - lastTurnAt)) {
				inFrame = false;
				schedule();
				return;
			}
		}
		if (centring) stepCentring(now);
		const rerank = rotating && now - lastRank > ROTATE_RERANK_MS;
		if (rotating) stepTurn(now);
		const moved = controls.update();
		if (moved) {
			projectionStale = true;
			settling = true;
			orderStale = true;
		}
		if (pendingHover) resolveHover(pendingHover);
		// The idle turn never stops the camera, so a pale theme re-sorts the
		// draw order whenever it re-chooses labels.
		if ((!moved || (rerank && rotating)) && orderStale) sortForBlending();
		if (dirty || moved) draw();
		if (!dragging && !centring && !wheeling) {
			// Re-choose labels once the camera stops, and every couple of seconds
			// of the idle turn; in between, move the chosen ones with the camera.
			if (labelsStale || (settling && !moved) || (rerank && rotating)) layoutLabels();
			else if (moved) followLabels();
			if (!moved) settling = false;
		}
		publishDraws();
		inFrame = false;
		if (moved || centring || rotating || pendingHover || dirty) schedule();
	}

	function draw(): void {
		dirty = false;
		// A collapsed host has nothing to show; its first real size draws.
		if (width === 0 || height === 0) return;
		renderer.render(scene, camera);
		draws++;
	}

	/** `data-draws` for tests and the perf checks: once a frame at most, and only on change. */
	function publishDraws(): void {
		if (draws === published) return;
		published = draws;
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
	// One timeout at a time. Pointer activity only records the time; when the
	// timeout fires early it re-arms itself for what is left of the 5 s.
	function clearIdle(): void {
		if (idleTimer !== null) clearTimeout(idleTimer);
		idleTimer = null;
	}

	function armIdle(): void {
		if (idleTimer !== null || destroyed) return;
		const wait = Math.max(0, AUTO_ROTATE_IDLE_MS - (performance.now() - lastActivity));
		idleTimer = setTimeout(onIdle, wait + 16);
	}

	function onIdle(): void {
		idleTimer = null;
		if (destroyed) return;
		const idleMs = performance.now() - lastActivity;
		if (idleMs < AUTO_ROTATE_IDLE_MS) {
			armIdle();
			return;
		}
		const ok = autoRotateAllowed({
			selected: highlight.selected.size,
			idleMs,
			hidden: document.hidden,
			reducedMotion: reducedMotion(),
			pressing: dragging || press !== null
		});
		// Not now: the next pointer activity, cleared selection, return to the
		// tab or to the viewport arms it again.
		if (!ok || count === 0 || rotating) return;
		onTop = canvasOnTop();
		if (!idleTurnContinues({ turnedMs, inView, onTop }, maxTurnMs)) {
			waitUncovered();
			return;
		}
		const now = performance.now();
		rotating = true;
		lastRank = now;
		lastTurnAt = now;
		lastCoverCheck = now;
		turnFrames = 0;
		schedule();
	}

	/**
	 * Covered by something else on the page (a modal sheet does not change the
	 * intersection): look again in a while, as long as nothing else stops it.
	 */
	function waitUncovered(): void {
		if (onTop || !inView || turnedMs >= maxTurnMs || destroyed) return;
		clearIdle();
		idleTimer = setTimeout(onIdle, COVER_CHECK_MS);
	}

	/** Whether the canvas is what the page shows at its centre (labels let pointers through). */
	function canvasOnTop(): boolean {
		const r = canvas.getBoundingClientRect();
		if (r.width === 0 || r.height === 0) return false;
		return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === canvas;
	}

	/** One paced step of the idle turn, by the time since the last, or its end. */
	function stepTurn(now: number): void {
		const dt = Math.min(0.1, Math.max(0, now - lastTurnAt) / 1000);
		lastTurnAt = now;
		turnFrames = 0;
		if (now - lastCoverCheck >= COVER_CHECK_MS) {
			lastCoverCheck = now;
			onTop = canvasOnTop();
		}
		if (!idleTurnContinues({ turnedMs, inView, onTop }, maxTurnMs)) {
			stopRotating();
			waitUncovered();
			return;
		}
		turnedMs += dt * 1000;
		turn(dt);
	}

	function onIntersect(entries: IntersectionObserverEntry[]): void {
		const e = entries[entries.length - 1];
		if (!e) return;
		inView = e.isIntersecting && e.intersectionRatio >= 0.499;
		if (!inView) stopRotating();
		else armIdle();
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
		turnedMs = 0;
		stopRotating();
		armIdle();
	}

	/** Re-sorts the star draw order far to near; only normal blending needs it. */
	function sortForBlending(): void {
		orderStale = false;
		if (!light || count < 2) return;
		project();
		const before = orderScratch.subarray(0, count);
		before.set(order.subarray(0, count));
		depthOrder(order, screen, count);
		for (let i = 0; i < count; i++) {
			if (order[i] === before[i]) continue;
			const index = starGeometry.getIndex();
			if (index) index.needsUpdate = true;
			dirty = true;
			return;
		}
	}

	// ── Colours and theme ────────────────────────────────────────────
	let linkRGB: RGB[] = [];

	function applyTheme(): void {
		const bg = resolve(theme.background);
		const wasLight = light;
		light = isLightBackground(bg);
		renderer.setClearColor(new Color().setRGB(bg[0], bg[1], bg[2], SRGBColorSpace), 1);
		linkRGB = LINK_KINDS.map((k) => resolve(theme.link[k]));
		if (light) {
			// A pale page: plain alpha, painted back to front.
			starMaterial.blending = NormalBlending;
			lineMaterial.blending = NormalBlending;
			orderStale = true;
		} else {
			// The night sky: screen blending (the shader writes premultiplied
			// colour), so overlapping stars brighten toward white but never
			// burn out as plain additive blending does in a dense core.
			starMaterial.blending = CustomBlending;
			starMaterial.blendSrc = OneFactor;
			starMaterial.blendDst = OneMinusSrcColorFactor;
			lineMaterial.blending = AdditiveBlending;
			if (wasLight) resetOrder();
		}
		starMaterial.uniforms.uLight.value = light ? 1 : 0;
		(starMaterial.uniforms.uHub.value as Color).setRGB(...resolve(theme.hub));
		(ringMaterial.uniforms.uColour.value as Color).setRGB(...resolve(theme.highlight));
		(backdropMaterial.uniforms.uColour.value as Color).setRGB(...resolve(theme.label));
		backdrop.visible = !light;
		labels.setTheme(theme);
	}

	function resetOrder(): void {
		for (let i = 0; i < count; i++) order[i] = i;
		const index = starGeometry.getIndex();
		if (index) index.needsUpdate = true;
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
		order = new Uint32Array(next);
		orderScratch = new Uint32Array(next);
		screen = new Float32Array(next * 3);
		radii = new Float32Array(next);
		weights = new Float32Array(next);
		tiers = new Uint8Array(next);
		litFlags = new Uint8Array(next);
		seedFlags = new Uint8Array(next);
		capacity = next;
		// New arrays need new GPU buffers: swap the geometry, free the old one.
		const g = new BufferGeometry();
		g.setAttribute('position', attribute(positions, 3));
		g.setAttribute('aColour', attribute(colours, 3));
		g.setAttribute('aSize', attribute(sizes, 1));
		g.setAttribute('aBright', attribute(bright, 1));
		g.setAttribute('aDim', attribute(dims, 1));
		g.setAttribute('aHub', attribute(hubs, 1));
		const index = new BufferAttribute(order, 1);
		index.setUsage(DynamicDrawUsage);
		g.setIndex(index);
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
		// Known ids keep their place, including ids a filter hid and has now
		// brought back; only newcomers are placed, around them. A fresh graph
		// (no id seen before) is laid out from scratch and framed.
		const changedSet = n !== count || graph.nodes.some((node) => !indexOf.has(node.id));
		const layout = chart.layout(graph);
		const fresh = chart.fresh;

		ensureCapacity(n);
		const sizeBoost = smallGraphBoost(n);
		const nextIndex = new Map<string, number>();
		ids = Array.from<string>({ length: n });
		texts.length = n;
		for (let i = 0; i < n; i++) {
			const node = graph.nodes[i];
			ids[i] = node.id;
			nextIndex.set(node.id, i);
			const p = layout.get(node.id) ?? [0, 0, 0];
			positions[i * 3] = p[0];
			positions[i * 3 + 1] = p[1];
			positions[i * 3 + 2] = p[2];
			const rgb = resolve(colourOf(node));
			colours[i * 3] = rgb[0];
			colours[i * 3 + 1] = rgb[1];
			colours[i * 3 + 2] = rgb[2];
			const hub = isHub(node);
			hubs[i] = hub ? 1 : 0;
			sizes[i] = nodeRadius(node) * (hub ? HUB_SCALE : STAR_SCALE) * sizeBoost;
			bright[i] = hub ? 0.7 : starBrightness(node.id, node.weight);
			weights[i] = hub ? node.weight * HUB_LABEL_WEIGHT : node.weight;
			texts[i] = truncateLabel(node.label);
			order[i] = i;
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
		const index = starGeometry.getIndex();
		if (index) index.needsUpdate = true;
		starGeometry.setDrawRange(0, count);
		projectionStale = true;
		orderStale = light;
		// A fresh graph is framed; an automatic view (untouched since the last
		// fit) also follows the set of visible stars as filters change it.
		if (fresh) autoView = nextCameraAutoView(autoView, 'fresh-graph');
		if (fresh || (autoView && changedSet)) fitCamera();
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
		const { distance, maxDistance } = automaticFit(f.distance);
		controls.maxDistance = maxDistance;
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
			const top = hubs[i] ? starPx.hubMaxPx : starPx.maxPx;
			const share = hubs[i] ? 0.5 : PICK_SHARE;
			radii[i] = starPixelSize(sizes[i], screen[i * 3 + 2], k, starPx.minPx, top) * share;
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

	function hideLabels(): void {
		labels.hide();
	}

	/** Chooses and places up to 24 labels: selected first, then lit, then the heaviest. */
	function layoutLabels(): void {
		labelsStale = false;
		lastRank = performance.now();
		if (count === 0 || width === 0 || height === 0) {
			labels.hide();
			return;
		}
		project();
		labels.layout({ screen, radii, tiers, weights, texts, count, width, height });
	}

	/** The glide after a drag and the idle turn: the same labels, moved with their stars. */
	function followLabels(): void {
		if (labels.visible === 0) return;
		project();
		labels.follow(screen);
	}

	// ── Input ────────────────────────────────────────────────────────
	type Press = { pointerId: number; x: number; y: number; t: number; moved: boolean };
	let press: Press | null = null;
	let lastClick: { id: string; t: number } | null = null;
	const pointers = new Set<number>();

	function onControlsStart(): void {
		dragging = true;
		centring = null;
		// A press alone (a click on a star) keeps the automatic view; only a
		// real move of the camera ends it, in `onControlsChange` and `onWheel`.
		autoView = nextCameraAutoView(autoView, 'press');
		noteActivity();
	}

	function onControlsChange(): void {
		autoView = nextCameraAutoView(autoView, controlsChangeEvent(pointers.size, gestureMoved));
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

	// Down and move listen in the capture phase, ahead of OrbitControls, so a
	// `change` the move causes already knows whether the gesture left the slop.
	function onPointerDown(e: PointerEvent): void {
		noteActivity();
		if (pointers.size === 0) {
			gestureX = e.clientX;
			gestureY = e.clientY;
			gestureMoved = false;
		}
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
		if (
			!gestureMoved &&
			pointers.has(e.pointerId) &&
			Math.hypot(e.clientX - gestureX, e.clientY - gestureY) > CLICK_SLOP_PX
		)
			gestureMoved = true;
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

	/**
	 * Each wheel or trackpad event is its own start/change/end, so a zoom
	 * would re-choose labels every frame. Hold them hidden until the run of
	 * events has been quiet for `WHEEL_SETTLE_MS`.
	 */
	function onWheel(): void {
		noteActivity();
		autoView = nextCameraAutoView(autoView, 'user-zoom');
		wheeling = true;
		hideLabels();
		labelsStale = true;
		if (wheelTimer !== null) clearTimeout(wheelTimer);
		wheelTimer = setTimeout(() => {
			wheelTimer = null;
			wheeling = false;
			schedule();
		}, WHEEL_SETTLE_MS);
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
	canvas.addEventListener('pointerdown', onPointerDown, { capture: true });
	canvas.addEventListener('pointermove', onPointerMove, { capture: true });
	canvas.addEventListener('pointerup', onPointerUp);
	canvas.addEventListener('pointercancel', onPointerCancel);
	canvas.addEventListener('pointerleave', onPointerLeave);
	canvas.addEventListener('wheel', onWheel, { passive: true });
	canvas.addEventListener('webglcontextlost', onContextLost);
	canvas.addEventListener('webglcontextrestored', onContextRestored);
	document.addEventListener('visibilitychange', onVisibility);
	const intersection =
		typeof IntersectionObserver === 'function'
			? new IntersectionObserver(onIntersect, { threshold: [0, 0.5, 1] })
			: null;
	intersection?.observe(host);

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
		autoView = nextCameraAutoView(autoView, 'centre-on');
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
		const aspectChanged = width === 0 || Math.abs(w / h - width / height) > 1e-3;
		width = w;
		height = h;
		dpr = ratio;
		renderer.setPixelRatio(ratio);
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		starPx = pointSizeLimits(ratio, maxPointSize, MIN_STAR_PX, MAX_STAR_PX, MAX_HUB_PX);
		starMaterial.uniforms.uPxPerUnit.value = pxPerUnit() * ratio;
		starMaterial.uniforms.uMinPx.value = starPx.minPx * ratio;
		starMaterial.uniforms.uMaxPx.value = starPx.maxPx * ratio;
		starMaterial.uniforms.uHubMaxPx.value = starPx.hubMaxPx * ratio;
		ringMaterial.uniforms.uPx.value =
			pointSizeLimits(ratio, maxPointSize, RING_PX, RING_PX, RING_PX).maxPx * ratio;
		backdropMaterial.uniforms.uPixelRatio.value = ratio;
		// Until the user takes the view, it follows the host: the first real
		// size (a host that started collapsed) and every change of shape refit.
		if (autoView && aspectChanged) fitCamera();
		projectionStale = true;
		labelsStale = true;
		orderStale = light;
		// Resizing cleared the drawing buffer: draw now so a blank frame never
		// reaches the screen, as the 2D renderer does.
		if (!document.hidden && !inFrame && !contextLost) {
			draw();
			if (!dragging) layoutLabels();
			// `data-draws` is written from the frame loop.
			schedule();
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
			if (wheelTimer !== null) clearTimeout(wheelTimer);
			wheelTimer = null;
			observer.disconnect();
			dprQuery?.removeEventListener('change', onPixelRatio);
			dprQuery = null;
			document.removeEventListener('visibilitychange', onVisibility);
			intersection?.disconnect();
			controls.removeEventListener('start', onControlsStart);
			controls.removeEventListener('change', onControlsChange);
			controls.removeEventListener('end', onControlsEnd);
			controls.dispose();
			canvas.removeEventListener('pointerdown', onPointerDown, { capture: true });
			canvas.removeEventListener('pointermove', onPointerMove, { capture: true });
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
			labels.destroy();
			canvas.remove();
			host.style.position = restorePosition;
			delete host.dataset.draws;
		}
	};
	return api;
}
