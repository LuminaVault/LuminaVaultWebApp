<script lang="ts">
	// Candidate C — "Gateway streams": labeled channel lines (the gateways you
	// already talk in) flowing into a central brain cluster. SSR = final state.

	const channels = [
		{ label: 'WhatsApp', y: 90 },
		{ label: 'Telegram', y: 190 },
		{ label: 'Matrix', y: 290 },
		{ label: 'Slack', y: 390 },
		{ label: 'Email', y: 490 }
	];

	const cluster = [
		{ x: 620, y: 290, r: 8, hot: true },
		{ x: 570, y: 230, r: 5 },
		{ x: 680, y: 240, r: 4.5 },
		{ x: 700, y: 330, r: 5, hot: true },
		{ x: 590, y: 360, r: 4.5 },
		{ x: 650, y: 400, r: 3.5 },
		{ x: 730, y: 280, r: 3.5 }
	];

	function stream(y: number): string {
		// gentle S-curve from the channel into the cluster core
		return `M 150 ${y} C 340 ${y}, 420 290, 612 290`;
	}
</script>

<svg
	viewBox="0 0 800 600"
	class="h-auto w-full"
	role="img"
	aria-label="Messages from every gateway flowing into one brain"
>
	<!-- channel labels -->
	<g
		font-family="var(--lv-font-mono)"
		font-size="12"
		letter-spacing="2"
		fill="var(--lv-text-secondary)"
	>
		{#each channels as channel (channel.label)}
			<text x="40" y={channel.y + 4}>{channel.label.toUpperCase()}</text>
			<circle cx="138" cy={channel.y} r="3" fill="var(--lv-primary)" />
		{/each}
	</g>

	<!-- streams -->
	<g fill="none" stroke="var(--lv-primary)" stroke-width="1.25" opacity="0.5">
		{#each channels as channel, i (channel.label)}
			<path d={stream(channel.y)} class="lv-draw-in" style="--i: {i}; --lv-draw-length: 640" />
		{/each}
	</g>

	<!-- cluster edges -->
	<g stroke="var(--lv-surface-stroke)" stroke-width="1">
		<path
			d="M 620 290 L 570 230 M 620 290 L 680 240 M 620 290 L 700 330 M 620 290 L 590 360 M 590 360 L 650 400 M 680 240 L 730 280"
		/>
	</g>

	<!-- cluster nodes -->
	{#each cluster as node, i (i)}
		<circle
			cx={node.x}
			cy={node.y}
			r={node.r}
			fill={node.hot ? 'var(--lv-accent)' : 'var(--lv-primary)'}
			opacity="0.9"
		/>
	{/each}
</svg>
