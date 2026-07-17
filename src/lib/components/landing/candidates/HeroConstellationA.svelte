<script lang="ts">
	// Candidate A — "Fragments assemble": captured glyphs (note, link, voice)
	// settle into the constellation. SSR renders the final lit state; edges
	// draw in only when motion is allowed (.lv-draw-in no-ops under
	// prefers-reduced-motion).

	type Node = { x: number; y: number; r: number; hot?: boolean };

	const nodes: Node[] = [
		{ x: 400, y: 300, r: 7, hot: true },
		{ x: 250, y: 180, r: 5 },
		{ x: 560, y: 160, r: 5, hot: true },
		{ x: 610, y: 340, r: 4 },
		{ x: 480, y: 460, r: 5 },
		{ x: 280, y: 430, r: 4 },
		{ x: 150, y: 300, r: 4 },
		{ x: 340, y: 90, r: 3.5 },
		{ x: 660, y: 230, r: 3.5 },
		{ x: 180, y: 500, r: 3.5, hot: true },
		{ x: 700, y: 470, r: 3 },
		{ x: 90, y: 140, r: 3 }
	];

	const edges: Array<[number, number]> = [
		[0, 1],
		[0, 2],
		[0, 3],
		[0, 4],
		[0, 5],
		[1, 6],
		[1, 7],
		[2, 8],
		[3, 10],
		[5, 9],
		[6, 11],
		[4, 10]
	];

	function edgePath([a, b]: [number, number]): string {
		const n1 = nodes[a];
		const n2 = nodes[b];
		return `M ${n1.x} ${n1.y} L ${n2.x} ${n2.y}`;
	}
</script>

<svg
	viewBox="0 0 800 600"
	class="h-auto w-full"
	role="img"
	aria-label="Captured fragments assembling into a constellation of connected memories"
>
	<!-- capture glyphs drifting at the edges -->
	<g fill="none" stroke="var(--lv-secondary)" stroke-width="1.5" opacity="0.55">
		<!-- note -->
		<rect x="60" y="60" width="26" height="32" rx="4" />
		<path d="M 66 70 h 14 M 66 78 h 14 M 66 86 h 8" />
		<!-- link -->
		<path d="M 720 90 a 8 8 0 0 1 11 11 l -8 8 a 8 8 0 0 1 -11 -11 M 726 106 l 10 -10" />
		<!-- voice -->
		<path d="M 60 520 v -14 a 8 8 0 0 1 16 0 v 14 a 8 8 0 0 1 -16 0 M 56 516 a 12 12 0 0 0 24 0" />
	</g>

	<!-- edges -->
	<g stroke="var(--lv-surface-stroke)" stroke-width="1">
		{#each edges as edge, i (i)}
			<path d={edgePath(edge)} class="lv-draw-in" style="--i: {i}; --lv-draw-length: 520" />
		{/each}
	</g>

	<!-- nodes -->
	{#each nodes as node, i (i)}
		<circle
			cx={node.x}
			cy={node.y}
			r={node.r}
			fill={node.hot ? 'var(--lv-accent)' : 'var(--lv-primary)'}
			opacity={node.hot ? 0.95 : 0.8}
		/>
		{#if node.hot}
			<circle
				cx={node.x}
				cy={node.y}
				r={node.r + 5}
				fill="none"
				stroke="var(--lv-accent)"
				stroke-width="1"
				opacity="0.35"
			/>
		{/if}
	{/each}
</svg>
