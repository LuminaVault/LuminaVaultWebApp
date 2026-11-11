// HER-235 3D viz — the three.js/force-graph half of the /brain route.
//
// Kept out of the component so the page file stays about layout and state:
// everything here is imperative WebGL setup that runs once per scene build.
// three.js cannot read CSS variables, so every colour resolves through
// `brainPalette()`, which samples the live theme tokens — that is what makes
// the canvas follow light mode instead of being painted dark.

import {
	activityColor,
	activityFromCreatedAt,
	brainPalette,
	radiusForScore
} from '#lib/brain/brain-palette.js';
import type { MemoryGraphNode, MemoryGraphResponse } from '#lib/brain/brain-view-model.svelte.js';
import type { components } from '#lib/types/generated/api.js';

// Moved here from the deleted knowledge view model; this whole file goes in the next task.
type KnowledgeNode = components['schemas']['KnowledgeNodeDTO'];
type KnowledgeEdge = components['schemas']['KnowledgeEdgeDTO'];

export type BrainGraphMode = 'memory' | 'knowledge';

/** A knowledge node widened with the fields the renderer shares with memories. */
export type KnowledgeRenderNode = KnowledgeNode & {
	title: string;
	score: number;
	graphKind: 'knowledge';
};

/** A knowledge edge in force-graph's source/target vocabulary. */
export type KnowledgeRenderLink = KnowledgeEdge & {
	source: string | KnowledgeRenderNode;
	target: string | KnowledgeRenderNode;
	weight: number;
};

/** Either kind of node, as force-graph hands it back with layout coordinates. */
export type BrainRenderNode = (MemoryGraphNode | KnowledgeRenderNode) & {
	x?: number;
	y?: number;
	z?: number;
};

export interface BrainGraphSource {
	mode: BrainGraphMode;
	memory: MemoryGraphResponse;
	knowledgeNodes: KnowledgeRenderNode[];
	knowledgeLinks: KnowledgeRenderLink[];
}

/**
 * Callbacks are functions rather than values because the renderer re-reads them
 * on every `refresh()` — highlight sets change as the user traces connections,
 * long after the scene was built.
 */
export interface BrainGraphCallbacks {
	highlightedMemoryIDs: () => Set<string>;
	highlightedKnowledgeNodeIDs: () => Set<string>;
	highlightedKnowledgeEdgeIDs: () => Set<string>;
	onMemoryNode: (node: MemoryGraphNode) => void;
	onKnowledgeNode: (node: KnowledgeRenderNode) => void;
	onKnowledgeLink: (link: KnowledgeRenderLink) => void;
	onBackground: () => void;
	/** Idle auto-rotate resumes only while nothing is pinned open. */
	shouldAutoRotate: () => boolean;
}

export interface BrainGraphHandle {
	/** Number of nodes actually placed in the scene. */
	readonly nodeCount: number;
	/** Re-runs the node and link accessors — call after a highlight changes. */
	refresh(): void;
	destroy(): void;
}

/** Reads the graph-semantic colour tokens once per scene build. */
function graphColors() {
	const read = (name: string, fallback: string) => {
		if (typeof document === 'undefined') return fallback;
		return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
	};
	return {
		highlight: read('--lv-graph-highlight', '#fbbf24'),
		contradicts: read('--lv-graph-contradicts', '#fb7185'),
		causal: read('--lv-graph-causal', '#fbbf24'),
		supports: read('--lv-graph-supports', '#34d399'),
		neutral: read('--lv-graph-neutral', '#67e8f9'),
		star: read('--lv-graph-star', '#9fd4ff')
	};
}

type GraphColors = ReturnType<typeof graphColors>;

/** Edge colour by claim relationship — the graph's one piece of real semantics. */
function predicateColor(predicate: KnowledgeEdge['predicate'], colors: GraphColors): string {
	switch (predicate) {
		case 'contradicts':
			return colors.contradicts;
		case 'causes':
		case 'precedes':
			return colors.causal;
		case 'supports':
			return colors.supports;
		default:
			return colors.neutral;
	}
}

/**
 * Stable per-provider hue so the same model always haloes the same colour.
 * Deliberately not themed: these identify a vendor, they are not UI chrome.
 */
function providerColor(value: string): number {
	let hash = 0;
	for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
	return [0x00d4ff, 0xa78bfa, 0x34d399, 0xf59e0b, 0xfb7185][hash % 5];
}

/** Claim > event > entity — confidence is separate, this is inherent salience. */
function nodeKindActivity(kind: KnowledgeNode['kind']): number {
	if (kind === 'claim') return 0.9;
	if (kind === 'event') return 0.6;
	return 0.25;
}

export function linkIsHighlighted(link: unknown, highlighted: Set<string>): boolean {
	const value = link as { source?: string | { id?: string }; target?: string | { id?: string } };
	const source = typeof value.source === 'string' ? value.source : value.source?.id;
	const target = typeof value.target === 'string' ? value.target : value.target?.id;
	return Boolean(source && target && highlighted.has(source) && highlighted.has(target));
}

/** Frames a node by pulling the camera back along its own radial vector. */
function flyTo(
	g: { cameraPosition: (p: object, look: object, ms: number) => void },
	node: { x?: number; y?: number; z?: number }
) {
	const dist = 120;
	const ratio = 1 + dist / Math.hypot(node.x || 1, node.y || 1, node.z || 1);
	g.cameraPosition(
		{ x: (node.x || 0) * ratio, y: (node.y || 0) * ratio, z: (node.z || 0) * ratio },
		{ x: node.x || 0, y: node.y || 0, z: node.z || 0 },
		900
	);
}

function makeStarfield(THREE: typeof import('three'), color: string) {
	const count = 2600;
	const positions = new Float32Array(count * 3);
	for (let i = 0; i < count; i++) {
		// Uniform-ish points on a large shell around the cluster.
		const r = 600 + Math.sin(i * 12.9898) * 240;
		const theta = i * 2.399963; // golden angle
		const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
		positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
		positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
		positions[i * 3 + 2] = r * Math.cos(phi);
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	const mat = new THREE.PointsMaterial({
		color: new THREE.Color(color),
		size: 1.4,
		sizeAttenuation: true,
		transparent: true,
		opacity: 0.55,
		depthWrite: false
	});
	return new THREE.Points(geo, mat);
}

function nodeTooltip(node: BrainRenderNode): string {
	if ('graphKind' in node) {
		return `${node.label} · ${node.kind} · ${Math.round(node.confidence * 100)}%`;
	}
	const model = node.provenance?.createdBy?.model;
	return model ? `${node.title} · ${model.provider}/${model.model}` : node.title;
}

/**
 * Builds the scene and returns a handle. three.js, 3d-force-graph and the bloom
 * pass are imported dynamically so they stay out of the SSR/Workers bundle and
 * code-split into a chunk that only loads when /brain opens.
 */
export async function createBrainGraph(
	host: HTMLElement,
	source: BrainGraphSource,
	callbacks: BrainGraphCallbacks
): Promise<BrainGraphHandle> {
	const THREE = await import('three');
	const ForceGraph3D = (await import('3d-force-graph')).default;
	const { UnrealBloomPass } = await import('three/examples/jsm/postprocessing/UnrealBloomPass.js');

	const palette = brainPalette();
	const colors = graphColors();
	const knowledge = source.mode === 'knowledge';

	// Fix nodes at the server's precomputed PCA positions (jitter-free,
	// embedding-meaningful). Nodes without a position force-settle.
	const nodes = knowledge
		? source.knowledgeNodes
		: source.memory.nodes.map((n) => ({
				...n,
				fx: n.position?.x,
				fy: n.position?.y,
				fz: n.position?.z
			}));
	const links = knowledge
		? source.knowledgeLinks
		: source.memory.edges.map((e) => ({ source: e.from, target: e.to, weight: e.weight }));

	const sphere = new THREE.SphereGeometry(1, 12, 12);
	const asNode = (o: unknown) => o as BrainRenderNode;
	const asKnowledgeLink = (o: unknown) => o as KnowledgeRenderLink;
	const highlightMesh = new THREE.Color(colors.highlight);
	const coldLink = palette.cold
		? `rgb(${palette.cold.r} ${palette.cold.g} ${palette.cold.b} / 0.28)`
		: 'rgba(101,220,229,0.28)';

	const g = new ForceGraph3D(host, { controlType: 'orbit' })
		.backgroundColor(palette.void)
		.graphData({ nodes, links })
		.nodeLabel((n) => nodeTooltip(asNode(n)))
		.nodeThreeObject((n) => {
			const node = asNode(n);
			const isKnowledge = 'graphKind' in node;
			const highlighted = isKnowledge
				? callbacks.highlightedKnowledgeNodeIDs().has(node.id)
				: callbacks.highlightedMemoryIDs().has(node.id);
			const activity = isKnowledge
				? nodeKindActivity(node.kind)
				: (node.activity ?? activityFromCreatedAt(node.createdAt));
			const mat = new THREE.MeshBasicMaterial({
				color: highlighted ? highlightMesh : activityColor(activity, palette),
				transparent: true,
				opacity: 0.95
			});
			const mesh = new THREE.Mesh(sphere, mat);
			mesh.scale.setScalar(radiusForScore(node.score) * (highlighted ? 1.65 : 1));
			if (isKnowledge) return mesh;
			const provenance = node.provenance?.createdBy?.model;
			if (!provenance) return mesh;
			const group = new THREE.Group();
			group.add(mesh);
			const halo = new THREE.Mesh(
				sphere,
				new THREE.MeshBasicMaterial({
					color: providerColor(provenance.provider),
					transparent: true,
					opacity: 0.25,
					depthWrite: false
				})
			);
			halo.scale.setScalar(radiusForScore(node.score) * 1.55);
			group.add(halo);
			return group;
		})
		.linkColor((link) => {
			const lit = knowledge
				? callbacks.highlightedKnowledgeEdgeIDs().has(asKnowledgeLink(link).id)
				: linkIsHighlighted(link, callbacks.highlightedMemoryIDs());
			if (lit) return colors.highlight;
			return knowledge ? predicateColor(asKnowledgeLink(link).predicate, colors) : coldLink;
		})
		.linkWidth((l) => {
			const lit = knowledge
				? callbacks.highlightedKnowledgeEdgeIDs().has(asKnowledgeLink(l).id)
				: linkIsHighlighted(l, callbacks.highlightedMemoryIDs());
			return lit ? 2.2 : 0.3 + ((l as { weight?: number }).weight ?? 0.5) * 0.8;
		})
		.linkOpacity(0.4)
		// Synapse-like signal flow along the stronger edges.
		.linkDirectionalParticles((l) => (((l as { weight?: number }).weight ?? 0) > 0.6 ? 2 : 0))
		.linkDirectionalParticleSpeed(0.006)
		.linkDirectionalParticleWidth(1.2)
		.onNodeClick((n) => {
			const node = asNode(n);
			flyTo(g, node);
			if ('graphKind' in node) {
				callbacks.onKnowledgeNode(node);
				return;
			}
			callbacks.onMemoryNode(node);
		})
		.onLinkClick((link) => {
			if (!knowledge) return;
			callbacks.onKnowledgeLink(asKnowledgeLink(link));
		})
		.onBackgroundClick(() => callbacks.onBackground());

	// ── Universe atmosphere ──────────────────────────────────────────
	const scene = g.scene();
	// Depth fog: distant nodes recede into the void.
	scene.fog = new THREE.FogExp2(palette.void, 0.0016);
	// Starfield backdrop.
	scene.add(makeStarfield(THREE, colors.star));

	// Stronger additive bloom → the "living brain" glow.
	const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 1.8, 0.7, 0.05);
	g.postProcessingComposer().addPass(bloom);

	// ── Idle auto-rotate (OrbitControls), paused on interaction ───────
	const reduce =
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const controls = g.controls() as { autoRotate: boolean; autoRotateSpeed: number };
	controls.autoRotateSpeed = 0.45;
	controls.autoRotate = !reduce;
	let cleanupInteract: (() => void) | null = null;
	if (!reduce) {
		const pause = () => (controls.autoRotate = false);
		const resume = () => {
			if (callbacks.shouldAutoRotate()) controls.autoRotate = true;
		};
		host.addEventListener('pointerdown', pause);
		window.addEventListener('pointerup', resume);
		cleanupInteract = () => {
			host.removeEventListener('pointerdown', pause);
			window.removeEventListener('pointerup', resume);
		};
	}

	return {
		nodeCount: nodes.length,
		refresh: () => g.refresh(),
		destroy: () => {
			cleanupInteract?.();
			(g as unknown as { _destructor?: () => void })._destructor?.();
		}
	};
}
