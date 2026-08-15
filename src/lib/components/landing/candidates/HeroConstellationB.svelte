<script lang="ts">
	// Candidate B — "Vault aperture": a keyhole ring of memory nodes orbiting
	// the winged-scroll sigil; edges radiate outward from the sealed center.
	// SSR = final state; radial edges draw in when motion is allowed.

	const CX = 400;
	const CY = 300;
	const RING = 180;
	const COUNT = 12;

	const ringNodes = Array.from({ length: COUNT }, (_, i) => {
		const angle = (i / COUNT) * Math.PI * 2 - Math.PI / 2;
		return {
			x: CX + Math.cos(angle) * RING,
			y: CY + Math.sin(angle) * RING,
			hot: i % 4 === 0
		};
	});
</script>

<svg
	viewBox="0 0 800 600"
	class="h-auto w-full"
	role="img"
	aria-label="A ring of memories orbiting the sealed vault"
>
	<!-- aperture rings -->
	<circle cx={CX} cy={CY} r={RING} fill="none" stroke="var(--lv-surface-stroke)" stroke-width="1" />
	<circle
		cx={CX}
		cy={CY}
		r={RING - 26}
		fill="none"
		stroke="var(--lv-surface-stroke)"
		stroke-width="0.75"
		stroke-dasharray="3 7"
		opacity="0.7"
	/>

	<!-- radial edges -->
	<g stroke="var(--lv-primary)" stroke-width="0.75" opacity="0.4">
		{#each ringNodes as node, i (i)}
			<path
				d={`M ${CX} ${CY} L ${node.x} ${node.y}`}
				class="lv-draw-in"
				style="--i: {i}; --lv-draw-length: 200"
			/>
		{/each}
	</g>

	<!-- ring nodes -->
	{#each ringNodes as node, i (i)}
		<circle
			cx={node.x}
			cy={node.y}
			r={node.hot ? 6 : 4}
			fill={node.hot ? 'var(--lv-accent)' : 'var(--lv-primary)'}
			opacity="0.9"
		/>
	{/each}

	<!-- sealed center: the winged-scroll mark -->
	<circle
		cx={CX}
		cy={CY}
		r="46"
		fill="var(--lv-background-base)"
		stroke="var(--lv-accent)"
		stroke-width="1.5"
	/>
	<image href="/brand/winged-scroll-vault.webp" x={CX - 30} y={CY - 30} width="60" height="60" />
</svg>
