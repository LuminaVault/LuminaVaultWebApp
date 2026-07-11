<script lang="ts">
	import type { MemoryGraphResponse, MemoryGraphNode } from '$lib/parity/types';

	const WIDTH = 900;
	const HEIGHT = 440;
	const CENTER_X = WIDTH / 2;
	const CENTER_Y = HEIGHT / 2;

	let { graph }: { graph: MemoryGraphResponse } = $props();

	type PositionedNode = MemoryGraphNode & {
		x: number;
		y: number;
		r: number;
	};

	const positioned = $derived.by(() => {
		const count = Math.max(1, graph.nodes.length);
		const radius = Math.min(WIDTH, HEIGHT) * 0.38;
		const nodes = graph.nodes.map((node, index): PositionedNode => {
			const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
			const score = Math.max(0, Math.min(1, node.score ?? 0));
			const ring = radius * (0.45 + (index % 5) * 0.1);
			return {
				...node,
				x: CENTER_X + Math.cos(angle) * ring,
				y: CENTER_Y + Math.sin(angle) * ring,
				r: node.kind === 'space' ? 10 : node.kind === 'wikiPage' ? 6 : 5 + score * 7
			};
		});
		const byID = new Map(nodes.map((node) => [node.id, node]));
		const edges = graph.edges
			.map((edge) => {
				const from = byID.get(edge.from);
				const to = byID.get(edge.to);
				return from && to ? { ...edge, from, to } : null;
			})
			.filter((edge) => edge !== null);
		return { nodes, edges };
	});

	function nodeClass(kind: MemoryGraphNode['kind']): string {
		switch (kind) {
			case 'space':
				return 'fill-cyan-300';
			case 'wikiPage':
				return 'fill-amber-300';
			default:
				return 'fill-primary';
		}
	}

	function edgeClass(kind: string): string {
		switch (kind) {
			case 'wikilink':
				return 'stroke-amber-300/55';
			case 'space':
				return 'stroke-cyan-300/50';
			case 'semantic':
				return 'stroke-primary/45';
			case 'temporal':
				return 'stroke-muted-foreground/35';
			default:
				return 'stroke-blue-300/40';
		}
	}
</script>

<div class="border-border/70 bg-card/40 overflow-hidden rounded-lg border">
	<svg class="h-[24rem] w-full" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img">
		<title>LuminaVault memory graph overview</title>
		<rect width={WIDTH} height={HEIGHT} class="fill-black/20" />
		<g>
			{#each positioned.edges.slice(0, 360) as edge, index (`${edge.from.id}-${edge.to.id}-${index}`)}
				<line
					x1={edge.from.x}
					y1={edge.from.y}
					x2={edge.to.x}
					y2={edge.to.y}
					class={edgeClass(edge.kind)}
					stroke-width={Math.max(0.6, edge.weight * 2.4)}
				/>
			{/each}
		</g>
		<g>
			{#each positioned.nodes as node (node.id)}
				<g>
					<circle
						cx={node.x}
						cy={node.y}
						r={node.r + 5}
						class={`${nodeClass(node.kind)} opacity-15 blur-sm`}
					/>
					<circle cx={node.x} cy={node.y} r={node.r} class={nodeClass(node.kind)} />
				</g>
			{/each}
		</g>
	</svg>
</div>
