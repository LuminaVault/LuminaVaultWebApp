<script lang="ts">
	// Decorative wall of vault fragments along the bottom of the hero. Plain 2D:
	// each slot sits on an arch via left / translate / rotate, and an inner
	// element sways so the two transforms never fight. Content: hero-cards.ts.
	import { backRow, frontRow, type HeroCard } from './hero-cards.js';

	type Slot = {
		card: HeroCard;
		row: 'front' | 'back';
		x: number;
		rot: number;
		y: number;
		z: number;
		show: 'base' | 'md' | 'lg';
		delay: number;
	};

	const r = (n: number) => Math.round(n * 100) / 100;

	// Front: 15 slots, x 0→100%, rotation +21°→−21°, pushed down 20% at the
	// centre and up to 36.8% at the edges so the row bleeds off the bottom.
	const front: Slot[] = frontRow.slice(0, 15).map((card, i) => ({
		card,
		row: 'front',
		x: r((i * 100) / 14),
		rot: 21 - 3 * i,
		y: r(20 + 16.8 * ((i - 7) / 7) ** 2),
		z: 20 - Math.abs(i - 7),
		show: [0, 4, 7, 10, 14].includes(i) ? 'base' : [2, 5, 9, 12].includes(i) ? 'md' : 'lg',
		delay: (i % 5) * 0.7
	}));

	// Back (md+): 14 slots, x 3.6→96.4%, rotation +15.6°→−15.6°, lifted at the
	// centre so the two rows form an arch.
	const back: Slot[] = backRow.slice(0, 14).map((card, i) => ({
		card,
		row: 'back',
		x: r(3.6 + (i * 92.8) / 13),
		rot: r(15.6 - 2.4 * i),
		y: r(-14.6 + 18.6 * ((i - 6.5) / 6.5) ** 2),
		z: 0,
		show: 'md',
		delay: ((i + 2) % 5) * 0.7
	}));

	const slots = [...back, ...front];
</script>

{#snippet face(card: HeroCard)}
	{#if card.kind === 'note'}
		<div class="pad">
			<p class="eyebrow">Lumen</p>
			<p class="title">{card.title}</p>
			<p class="body">{card.body}</p>
			<p class="links">
				{#each card.links as link (link)}
					<span class="wikilink">[[{link}]]</span>
				{/each}
			</p>
			<p class="tags">
				{#each card.tags as tag (tag)}<span class="tag">{tag}</span>{/each}
			</p>
		</div>
	{:else if card.kind === 'graph'}
		<div class="pad graph">
			<p class="eyebrow">{card.label}</p>
			<svg viewBox="0 0 100 100" class="graph-svg">
				<g class="edges">
					<line x1="50" y1="48" x2="22" y2="24" /><line x1="50" y1="48" x2="80" y2="20" />
					<line x1="50" y1="48" x2="18" y2="70" /><line x1="50" y1="48" x2="78" y2="74" />
					<line x1="50" y1="48" x2="52" y2="88" /><line x1="22" y1="24" x2="80" y2="20" />
					<line x1="18" y1="70" x2="52" y2="88" /><line x1="80" y1="20" x2="92" y2="46" />
					<line x1="78" y1="74" x2="92" y2="46" />
				</g>
				<circle cx="50" cy="48" r="7" class="hub" />
				{#each [[22, 24], [80, 20], [18, 70], [78, 74], [52, 88], [92, 46]] as [cx, cy] (`${cx}-${cy}`)}
					<circle {cx} {cy} r="3.6" class="node" />
				{/each}
			</svg>
			<p class="count">{card.count}</p>
		</div>
	{:else if card.kind === 'agent'}
		<div class="pad">
			<p class="eyebrow accent">{card.agent} · {card.when}</p>
			<ul class="actions">
				{#each card.actions as action (action)}
					<li><span class="tick">✓</span>{action}</li>
				{/each}
			</ul>
		</div>
	{:else if card.kind === 'capture'}
		<div class="pad">
			<p class="eyebrow">{card.source}</p>
			<p class="title">{card.title}</p>
			<div class="wave" aria-hidden="true">
				{#each [30, 60, 45, 80, 55, 95, 40, 70, 35, 85, 50, 65, 30, 75, 45] as h, i (i)}
					<span style="height: {h}%"></span>
				{/each}
			</div>
			<p class="meta">{card.seconds} · sealed</p>
		</div>
	{:else if card.kind === 'recall'}
		<div class="pad">
			<p class="eyebrow">Recall</p>
			<p class="query">“{card.query}”</p>
			<ul class="hits">
				{#each card.hits as hit (hit.title)}
					<li><span>{hit.title}</span><span class="score">{hit.score}</span></li>
				{/each}
			</ul>
		</div>
	{:else if card.kind === 'brief'}
		<div class="pad">
			<p class="eyebrow accent">{card.day}</p>
			<ul class="brief">
				{#each card.items as item (item)}<li>{item}</li>{/each}
			</ul>
		</div>
	{:else if card.kind === 'gateway'}
		<div class="pad">
			<p class="eyebrow">Gateway · {card.via}</p>
			<p class="bubble" class:mine={card.from === 'You'}>{card.text}</p>
			<p class="meta">{card.from}</p>
		</div>
	{:else if card.kind === 'image'}
		<img src={card.src} alt="" loading="lazy" decoding="async" class="shot" />
	{/if}
{/snippet}

<div class="wall" aria-hidden="true">
	{#each slots as s, i (i)}
		<div
			class="slot {s.row} show-{s.show}"
			style="--x: {s.x}%; --rot: {s.rot}deg; --y: {s.y}%; z-index: {s.z}"
		>
			<div class="card lv-glass-card" style="animation-delay: {s.delay}s">
				<div class="face">{@render face(s.card)}</div>
			</div>
		</div>
	{/each}
	<div class="wall-fade"></div>
</div>

<style>
	.wall {
		position: absolute;
		inset-inline: 0;
		bottom: 0;
		height: calc(var(--card-h) * 1.45);
		overflow: hidden;
		pointer-events: none;
		user-select: none;
	}

	.slot {
		position: absolute;
		bottom: 0;
		left: var(--x);
		transform-origin: bottom;
		rotate: calc(var(--rot) * 0.55);
		translate: -50% var(--y);
	}
	.slot.back {
		scale: 0.9;
	}
	.show-md,
	.show-lg {
		display: none;
	}
	@media (min-width: 768px) {
		.slot {
			rotate: var(--rot);
		}
		.show-md {
			display: block;
		}
	}
	@media (min-width: 1024px) {
		.show-lg {
			display: block;
		}
	}

	.card {
		position: relative;
		height: var(--card-h);
		aspect-ratio: 2 / 3;
		border-radius: 16px;
		overflow: hidden;
		/* Opaque base under the glass so neighbouring cards don't bleed through. */
		background-color: var(--background);
		font-size: calc(var(--card-h) / 20);
		line-height: 1.3;
		color: var(--foreground);
		animation: sway 7s ease-in-out infinite;
	}
	/* Fade each card towards the page so the wall sits behind the copy. */
	.card::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(to top, rgb(var(--lv-background-rgb) / 0.5), transparent 60%);
	}
	.face {
		height: 100%;
		filter: brightness(0.75) saturate(0.85);
	}
	:global(:root:not(.dark)) .face {
		filter: brightness(0.97);
	}
	@keyframes sway {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(-10px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.card {
			animation: none;
		}
	}

	.wall-fade {
		position: absolute;
		inset-inline: 0;
		bottom: 0;
		height: 3rem;
		z-index: 30;
		background: linear-gradient(to top, var(--background), transparent);
	}

	p,
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.pad {
		height: 100%;
		padding: 1.1em 1em;
		display: flex;
		flex-direction: column;
		gap: 0.55em;
	}
	.eyebrow {
		font-family: var(--lv-font-mono);
		font-size: 0.72em;
		font-weight: 600;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}
	.accent {
		color: var(--lv-primary);
	}
	.title {
		font-family: var(--lv-font-display, Georgia, serif);
		font-size: 1.25em;
		font-weight: 600;
		line-height: 1.15;
	}
	.body {
		color: var(--muted-foreground);
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3em 0.5em;
	}
	.wikilink {
		color: var(--lv-primary);
		font-family: var(--lv-font-mono);
		font-size: 0.82em;
	}
	.tags {
		margin-top: auto;
	}
	.tag {
		display: inline-block;
		padding: 0.1em 0.55em;
		border-radius: 99px;
		background: rgb(var(--lv-accent-rgb) / 0.14);
		color: var(--lv-accent);
		font-size: 0.8em;
		font-weight: 600;
	}
	.meta {
		color: var(--muted-foreground);
		font-size: 0.8em;
	}

	.graph-svg {
		width: 100%;
		flex: 1;
		min-height: 0;
	}
	.edges line {
		stroke: rgb(var(--lv-primary-rgb) / 0.45);
		stroke-width: 0.8;
	}
	.hub {
		fill: var(--lv-accent);
	}
	.node {
		fill: var(--lv-primary);
	}
	.count {
		font-family: var(--lv-font-display, Georgia, serif);
		font-size: 1.5em;
		font-weight: 600;
	}

	.actions,
	.brief,
	.hits {
		display: flex;
		flex-direction: column;
		gap: 0.6em;
	}
	.actions li {
		display: flex;
		gap: 0.45em;
	}
	.tick {
		color: var(--lv-primary);
		font-weight: 700;
	}
	.brief li {
		padding-left: 0.8em;
		border-left: 2px solid rgb(var(--lv-primary-rgb) / 0.5);
	}

	.wave {
		display: flex;
		align-items: center;
		gap: 0.2em;
		height: 3.2em;
	}
	.wave span {
		flex: 1;
		border-radius: 99px;
		background: linear-gradient(to top, var(--lv-primary), var(--lv-accent));
	}

	.query {
		font-style: italic;
	}
	.hits li {
		display: flex;
		justify-content: space-between;
		gap: 0.5em;
		padding: 0.4em 0.55em;
		border-radius: 0.5em;
		background: var(--lv-surface);
		font-size: 0.9em;
	}
	.score {
		font-family: var(--lv-font-mono);
		color: var(--lv-primary);
	}

	.bubble {
		align-self: flex-start;
		max-width: 92%;
		padding: 0.55em 0.75em;
		border-radius: 1em 1em 1em 0.25em;
		background: var(--lv-surface);
		border: 1px solid var(--lv-surface-stroke);
	}
	.bubble.mine {
		align-self: flex-end;
		border-radius: 1em 1em 0.25em 1em;
		background: rgb(var(--lv-primary-rgb) / 0.16);
	}

	.shot {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: top;
	}
</style>
