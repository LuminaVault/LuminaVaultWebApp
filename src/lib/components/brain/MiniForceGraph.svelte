<script lang="ts" module>
	/** One node of the lightweight 3D preview. Positions roughly normalized to [-1, 1]. */
	export type MiniGraphNode = {
		id: string;
		label?: string;
		x: number;
		y: number;
		z: number;
		/** 0 (cold) … 1 (hot) — drives color + size. */
		activity: number;
	};

	export type MiniGraphLink = { source: string; target: string };
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import BrainCoreSphere from '$lib/components/dashboard/BrainCoreSphere.svelte';
	import { activityColor, brainPalette } from '$lib/brain/brain-palette';

	let {
		nodes,
		links = null,
		interactive = false,
		maxNodes = 60,
		height = 200
	}: {
		nodes: MiniGraphNode[];
		/** Optional explicit links; when omitted a nearest-neighbor mesh is derived. */
		links?: MiniGraphLink[] | null;
		interactive?: boolean;
		maxNodes?: number;
		height?: number;
	} = $props();

	let container = $state<HTMLDivElement | null>(null);
	let fallback = $state(false);

	// Server positions are ~[-1, 1]; spread them into scene units.
	const POSITION_SCALE = 90;

	/** Connect every node to its nearest neighbor (deduped) — enough structure to read as a graph. */
	function nearestNeighborLinks(sample: MiniGraphNode[]): MiniGraphLink[] {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Function-local dedupe key set; it does not outlive this call.
		const seen = new Set<string>();
		const result: MiniGraphLink[] = [];
		for (const node of sample) {
			let best: MiniGraphNode | null = null;
			let bestDist = Infinity;
			for (const other of sample) {
				if (other.id === node.id) continue;
				const d = (node.x - other.x) ** 2 + (node.y - other.y) ** 2 + (node.z - other.z) ** 2;
				if (d < bestDist) {
					bestDist = d;
					best = other;
				}
			}
			if (!best) continue;
			const key = [node.id, best.id].sort().join('→');
			if (seen.has(key)) continue;
			seen.add(key);
			result.push({ source: node.id, target: best.id });
		}
		return result;
	}

	onMount(() => {
		if (!browser) return;
		const reduce =
			typeof window.matchMedia === 'function' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reduce || nodes.length === 0 || !container) {
			fallback = true;
			return;
		}

		let graph: { _destructor?: () => void } | null = null;
		let disposed = false;

		(async () => {
			// Dynamic imports keep three.js out of the SSR/Workers bundle and reuse
			// the chunk already code-split for /brain.
			const THREE = await import('three');
			const ForceGraph3D = (await import('3d-force-graph')).default;
			if (disposed || !container) return;

			const palette = brainPalette();
			const sample = [...nodes].sort((a, b) => b.activity - a.activity).slice(0, maxNodes);
			const renderNodes = sample.map((node) => ({
				...node,
				fx: node.x * POSITION_SCALE,
				fy: node.y * POSITION_SCALE,
				fz: node.z * POSITION_SCALE
			}));
			const renderLinks = links ?? nearestNeighborLinks(sample);

			const sphere = new THREE.SphereGeometry(1, 10, 10);
			const asNode = (o: unknown) => o as MiniGraphNode;

			// No bloom pass here on purpose — the preview must stay cheap.
			const g = new ForceGraph3D(container, { controlType: 'orbit' })
				.width(container.clientWidth || height)
				.height(height)
				.backgroundColor('rgba(0,0,0,0)')
				.showNavInfo(false)
				.enableNodeDrag(false)
				.enablePointerInteraction(interactive)
				.cooldownTicks(0)
				.nodeLabel((n) => (interactive ? (asNode(n).label ?? '') : ''))
				.nodeThreeObject((n) => {
					const node = asNode(n);
					const mesh = new THREE.Mesh(
						sphere,
						new THREE.MeshBasicMaterial({
							color: activityColor(node.activity, palette),
							transparent: true,
							opacity: 0.95
						})
					);
					mesh.scale.setScalar(2.2 + node.activity * 2.8);
					return mesh;
				})
				.linkColor(() => `rgb(${palette.cold.r} ${palette.cold.g} ${palette.cold.b} / 0.3)`)
				.linkOpacity(0.35)
				.linkWidth(0.4)
				.graphData({ nodes: renderNodes, links: renderLinks });

			g.cameraPosition({ x: 0, y: 0, z: POSITION_SCALE * 3.2 });

			// Gentle idle auto-rotate. When non-interactive the wrapper blocks all
			// pointer events, so the controls never leave their idle state.
			const controls = g.controls() as { autoRotate: boolean; autoRotateSpeed: number };
			controls.autoRotateSpeed = 0.6;
			controls.autoRotate = true;

			graph = g as unknown as { _destructor?: () => void };
		})();

		return () => {
			disposed = true;
			graph?._destructor?.();
		};
	});
</script>

{#if fallback}
	<BrainCoreSphere size={height} />
{:else}
	<div
		bind:this={container}
		class="overflow-hidden {interactive ? '' : 'pointer-events-none'}"
		style={`height:${height}px`}
		role="img"
		aria-label="Brain graph preview"
	></div>
{/if}
