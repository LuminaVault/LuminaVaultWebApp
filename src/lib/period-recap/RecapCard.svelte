<script lang="ts">
	import CountUp from './CountUp.svelte';
	import {
		bucketName,
		deltaLabel,
		hourLabel,
		memoriesTotal,
		normalise,
		periodName,
		personaFor,
		themesText,
		weekdayName,
		type PeriodRecap,
		type RecapCardKind
	} from './period-recap.js';
	import { shareCardModel } from './share-card.js';

	let {
		recap,
		kind,
		onShare,
		onReplay,
		sharing = false
	}: {
		recap: PeriodRecap;
		kind: RecapCardKind;
		onShare?: () => void;
		onReplay?: () => void;
		sharing?: boolean;
	} = $props();

	const span = $derived(recap.period === 'month' ? 'month' : 'year');
	const name = $derived(periodName(recap));
	const memories = $derived(memoriesTotal(recap));
	const seriesBars = $derived(normalise(recap.captures?.series.map((b) => b.count) ?? []));
	const weekdayBars = $derived(normalise(recap.peak?.weekdayCounts ?? []));
	const hourBars = $derived(normalise(recap.rhythm?.hourCounts ?? []));
	const persona = $derived(personaFor(recap.rhythm?.persona));
	const themes = $derived(themesText(recap));
	const sentenceWords = $derived(themes.sentence.split(' '));
	const summary = $derived(shareCardModel(recap));
	const captureDelta = $derived(
		recap.captures
			? deltaLabel(memories, recap.captures.previousCaptures + recap.captures.previousLearned)
			: null
	);
	const chatDelta = $derived(
		recap.chats ? deltaLabel(recap.chats.messagesSent, recap.chats.previousMessagesSent) : null
	);
	const weekdayLetters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

	/** A point on the 24-hour clock: hour 0 at the top, clockwise. */
	function clockPoint(hour: number, radius: number) {
		const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
		return { x: 120 + Math.cos(angle) * radius, y: 120 + Math.sin(angle) * radius };
	}
</script>

<div class="card flex h-full w-full flex-col justify-center gap-5 px-8 pt-16 pb-24 sm:px-14">
	{#if kind === 'intro'}
		<p class="eyebrow rise" style="--d: 0ms">Your</p>
		<h2 class="display pop" style="--d: 120ms">{name}</h2>
		<p class="lead rise" style="--d: 420ms">
			{recap.isComplete ? 'in review' : 'so far'}
		</p>
		<p class="hint rise" style="--d: 900ms">Tap to begin · hold to pause</p>
	{:else if kind === 'captures' && recap.captures}
		<p class="eyebrow rise" style="--d: 0ms">This {span} you kept</p>
		<p class="number pop" style="--d: 120ms"><CountUp value={memories} /></p>
		<p class="lead rise" style="--d: 300ms">memories</p>
		<p class="body rise" style="--d: 480ms">
			{recap.captures.captures} you saved, {recap.captures.learned} Lumina learned for you.
		</p>
		{#if captureDelta}
			<p class="chip rise" style="--d: 620ms">{captureDelta} on the {span} before</p>
		{/if}
		<div class="bars" aria-hidden="true">
			{#each seriesBars as height, i (i)}
				<span class="bar grow" style="--h: {height}; --d: {500 + i * (span === 'year' ? 60 : 18)}ms"
				></span>
			{/each}
		</div>
	{:else if kind === 'peak' && recap.peak}
		<p class="eyebrow rise" style="--d: 0ms">Your busiest {span === 'year' ? 'month' : 'day'}</p>
		<h2 class="display pop" style="--d: 120ms">{bucketName(recap.peak.busiest.key)}</h2>
		<p class="body rise" style="--d: 360ms">
			{recap.peak.busiest.count} memories in one {span === 'year' ? 'month' : 'day'}.
		</p>
		<div class="weekdays" aria-hidden="true">
			{#each weekdayBars as height, i (i)}
				<div class="weekday">
					<div class="track">
						<span
							class="bar grow"
							class:hot={i + 1 === recap.peak.busiestWeekday}
							style="--h: {height}; --d: {500 + i * 80}ms"
						></span>
					</div>
					<span class="letter">{weekdayLetters[i]}</span>
				</div>
			{/each}
		</div>
		<p class="lead rise" style="--d: 1100ms">
			{weekdayName(recap.peak.busiestWeekday)}s were your day.
		</p>
	{:else if kind === 'rhythm' && recap.rhythm}
		<p class="eyebrow rise" style="--d: 0ms">You're</p>
		<h2 class="display pop" style="--d: 120ms">{persona.title}</h2>
		<p class="body rise" style="--d: 360ms">{persona.line}</p>
		<svg class="clock spin-in" viewBox="0 0 240 240" aria-hidden="true">
			<circle cx="120" cy="120" r="52" class="clock-face" />
			{#each hourBars as height, hour (hour)}
				{@const inner = clockPoint(hour, 60)}
				{@const outer = clockPoint(hour, 60 + 52 * height)}
				<line
					x1={inner.x}
					y1={inner.y}
					x2={outer.x}
					y2={outer.y}
					class="clock-ray"
					class:hot={hour === recap.rhythm.peakHour}
				/>
			{/each}
		</svg>
		<p class="lead rise" style="--d: 900ms">Peak hour: {hourLabel(recap.rhythm.peakHour)}</p>
	{:else if kind === 'topics' && recap.topics}
		<p class="eyebrow rise" style="--d: 0ms">You kept coming back to</p>
		<ul class="flex flex-wrap gap-3">
			{#each recap.topics.topTags as tag, i (tag.label)}
				<li class="tag pop" style="--d: {150 + i * 140}ms; --s: {1.25 - i * 0.08}">
					#{tag.label}<span class="tag-count">{tag.count}</span>
				</li>
			{/each}
		</ul>
		{#if recap.topics.topSpace}
			<p class="body rise" style="--d: 900ms">
				Most of it lived in <strong>{recap.topics.topSpace.label}</strong>.
			</p>
		{/if}
	{:else if kind === 'chats' && recap.chats}
		<p class="eyebrow rise" style="--d: 0ms">You asked Lumina</p>
		<p class="number pop" style="--d: 120ms"><CountUp value={recap.chats.messagesSent} /></p>
		<p class="lead rise" style="--d: 300ms">questions</p>
		<p class="body rise" style="--d: 480ms">
			across {recap.chats.conversations}
			{recap.chats.conversations === 1 ? 'conversation' : 'conversations'}.
		</p>
		{#if chatDelta}
			<p class="chip rise" style="--d: 620ms">{chatDelta} on the {span} before</p>
		{/if}
	{:else if kind === 'skills' && recap.skills}
		<p class="eyebrow rise" style="--d: 0ms">Your agents went to work</p>
		<p class="number pop" style="--d: 120ms"><CountUp value={recap.skills.runs} /></p>
		<p class="lead rise" style="--d: 300ms">runs</p>
		{#if recap.skills.topSkill}
			<p class="body rise" style="--d: 480ms">
				Your favourite: <strong>{recap.skills.topSkill.label}</strong>, {recap.skills.topSkill
					.count}
				times.
			</p>
		{/if}
	{:else if kind === 'streak' && recap.streak}
		<p class="eyebrow rise" style="--d: 0ms">Your longest streak</p>
		<p class="number pop" style="--d: 120ms"><CountUp value={recap.streak.longestDays} /></p>
		<p class="lead rise" style="--d: 300ms">
			{recap.streak.longestDays === 1 ? 'day' : 'days'} in a row
		</p>
		{#if recap.streak.longestStart && recap.streak.longestEnd && recap.streak.longestDays > 1}
			<p class="body rise" style="--d: 480ms">
				{bucketName(recap.streak.longestStart)} to {bucketName(recap.streak.longestEnd)}.
			</p>
		{/if}
		<div class="meter rise" style="--d: 640ms" aria-hidden="true">
			<span
				class="meter-fill grow-x"
				style="--w: {recap.streak.totalDays === 0
					? 0
					: recap.streak.activeDays / recap.streak.totalDays}; --d: 760ms"
			></span>
		</div>
		<p class="body rise" style="--d: 760ms">
			You showed up on {recap.streak.activeDays} of {recap.streak.totalDays} days.
		</p>
	{:else if kind === 'achievements' && recap.achievements}
		<p class="eyebrow rise" style="--d: 0ms">You unlocked</p>
		<p class="number pop" style="--d: 120ms"><CountUp value={recap.achievements.unlocked} /></p>
		<p class="lead rise" style="--d: 300ms">
			{recap.achievements.unlocked === 1 ? 'badge' : 'badges'}
		</p>
		<ul class="flex flex-col gap-2">
			{#each recap.achievements.items as item, i (item.key)}
				<li class="badge rise" style="--d: {480 + i * 120}ms">✦ {item.title}</li>
			{/each}
		</ul>
	{:else if kind === 'themes' && recap.themes}
		<p class="eyebrow rise" style="--d: 0ms">Your {span} in a sentence</p>
		{#if themes.headline}
			<h2 class="display small pop" style="--d: 120ms">{themes.headline}</h2>
		{/if}
		<p class="sentence">
			<!-- The space is an expression: Svelte trims literal whitespace between
			     each-block items, and inline-block words would run together. -->
			{#each sentenceWords as word, i (i)}
				<span class="word" style="--d: {400 + i * 90}ms">{word}</span>{i < sentenceWords.length - 1
					? ' '
					: ''}
			{/each}
		</p>
		{#if recap.themes.status === 'ready' && recap.themes.themes.length > 0}
			<ul class="flex flex-wrap gap-2">
				{#each recap.themes.themes as theme, i (theme)}
					<li class="chip pop" style="--d: {1600 + i * 140}ms">{theme}</li>
				{/each}
			</ul>
		{/if}
	{:else if kind === 'summary'}
		<p class="eyebrow rise" style="--d: 0ms">{summary.eyebrow}</p>
		<h2 class="display small pop" style="--d: 120ms">{name}</h2>
		<dl class="grid grid-cols-2 gap-x-6 gap-y-5">
			{#each summary.stats as stat, i (stat.label)}
				<div class="rise" style="--d: {280 + i * 90}ms">
					<dt class="stat-label">{stat.label}</dt>
					<dd class="stat-value" class:primary={i === 0}>{stat.value}</dd>
				</div>
			{/each}
		</dl>
		<p class="lead accent rise" style="--d: 900ms">{summary.persona}</p>
		<div class="actions rise pointer-events-auto flex flex-wrap gap-3" style="--d: 1000ms">
			<button type="button" class="action primary" onclick={onShare} disabled={sharing}>
				{sharing ? 'Preparing…' : 'Share image'}
			</button>
			<button type="button" class="action" onclick={onReplay}>Replay</button>
		</div>
	{/if}
</div>

<style>
	.card {
		color: var(--lv-text-primary);
		font-family: var(--lv-font-body);
	}
	.eyebrow {
		color: var(--lv-text-secondary);
		font-size: 1.05rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.display {
		font-family: var(--lv-font-display);
		font-size: clamp(3.2rem, 14vw, 6.5rem);
		font-weight: 800;
		line-height: 0.95;
		letter-spacing: -0.03em;
	}
	.display.small {
		font-size: clamp(2.4rem, 10vw, 4.5rem);
	}
	.number {
		font-family: var(--lv-font-display);
		font-size: clamp(4.5rem, 22vw, 9rem);
		font-weight: 800;
		line-height: 0.9;
		color: var(--lv-primary);
		text-shadow: 0 0 48px rgb(var(--lv-primary-rgb) / 0.45);
	}
	.lead {
		font-size: clamp(1.4rem, 5vw, 2rem);
		font-weight: 700;
	}
	.lead.accent {
		color: var(--lv-accent);
	}
	.body {
		max-width: 28rem;
		color: var(--lv-text-secondary);
		font-size: 1.1rem;
		line-height: 1.5;
	}
	.body strong {
		color: var(--lv-text-primary);
	}
	.hint {
		color: var(--lv-text-secondary);
		font-size: 0.9rem;
	}
	.chip,
	.tag,
	.badge {
		width: fit-content;
		border: 1px solid var(--lv-surface-stroke);
		border-radius: 999px;
		background: var(--lv-surface);
		padding: 0.35rem 0.9rem;
		font-weight: 600;
	}
	.tag {
		font-size: calc(1.15rem * var(--s, 1));
		padding: 0.5rem 1.1rem;
	}
	.tag-count {
		margin-left: 0.5rem;
		color: var(--lv-text-secondary);
		font-size: 0.8em;
	}
	.badge {
		border-radius: 0.75rem;
	}
	.bars {
		display: flex;
		align-items: flex-end;
		gap: 3px;
		height: 7rem;
	}
	.bar {
		flex: 1;
		min-height: 3px;
		height: calc(var(--h) * 100%);
		border-radius: 3px 3px 0 0;
		background: linear-gradient(to top, var(--lv-primary), var(--lv-secondary));
		transform-origin: bottom;
	}
	.bar.hot {
		background: var(--lv-accent);
	}
	.weekdays {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 0.6rem;
		height: 8rem;
	}
	.weekday {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: stretch;
		gap: 0.35rem;
	}
	/* The bar's `flex: 1` is its width in a row; in this column it would be
	   its height, so each bar sits in a row track of its own. */
	.track {
		flex: 1;
		display: flex;
		align-items: flex-end;
	}
	.letter {
		color: var(--lv-text-secondary);
		font-size: 0.8rem;
		text-align: center;
	}
	.clock {
		width: min(16rem, 70vw);
		align-self: center;
	}
	.clock-face {
		fill: none;
		stroke: var(--lv-surface-stroke);
		stroke-width: 1.5;
	}
	.clock-ray {
		stroke: var(--lv-primary);
		stroke-width: 5;
		stroke-linecap: round;
	}
	.clock-ray.hot {
		stroke: var(--lv-accent);
	}
	.sentence {
		font-family: var(--lv-font-display);
		font-size: clamp(1.6rem, 6.5vw, 2.6rem);
		font-weight: 700;
		line-height: 1.2;
	}
	.word {
		display: inline-block;
		opacity: 0;
		animation: rise 420ms var(--lv-ease-lumen, ease-out) var(--d, 0ms) forwards;
	}
	.meter {
		height: 0.6rem;
		max-width: 24rem;
		overflow: hidden;
		border-radius: 999px;
		background: var(--lv-surface);
	}
	.meter-fill {
		display: block;
		height: 100%;
		width: calc(var(--w) * 100%);
		border-radius: inherit;
		background: linear-gradient(to right, var(--lv-accent), var(--lv-primary));
		transform-origin: left;
	}
	.stat-label {
		color: var(--lv-text-secondary);
		font-size: 0.85rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.stat-value {
		font-family: var(--lv-font-display);
		font-size: 2.4rem;
		font-weight: 800;
	}
	.stat-value.primary {
		color: var(--lv-primary);
	}
	.action {
		border: 1px solid var(--lv-surface-stroke);
		border-radius: 999px;
		background: var(--lv-surface);
		padding: 0.7rem 1.4rem;
		font-weight: 700;
		color: var(--lv-text-primary);
	}
	.action.primary {
		border-color: transparent;
		background: var(--lv-primary);
		color: var(--lv-background-base);
	}
	.action:disabled {
		opacity: 0.6;
	}
	.action:focus-visible {
		outline: 2px solid var(--lv-accent);
		outline-offset: 2px;
	}

	.rise {
		opacity: 0;
		animation: rise 520ms var(--lv-ease-lumen, ease-out) var(--d, 0ms) forwards;
	}
	.pop {
		opacity: 0;
		animation: pop 640ms cubic-bezier(0.2, 1.4, 0.4, 1) var(--d, 0ms) forwards;
	}
	.grow {
		transform: scaleY(0);
		animation: grow 700ms cubic-bezier(0.2, 1.2, 0.4, 1) var(--d, 0ms) forwards;
	}
	.grow-x {
		transform: scaleX(0);
		animation: grow-x 900ms var(--lv-ease-lumen, ease-out) var(--d, 0ms) forwards;
	}
	.spin-in {
		opacity: 0;
		animation: spin-in 900ms var(--lv-ease-lumen, ease-out) 300ms forwards;
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(18px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: scale(0.7);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes grow {
		to {
			transform: scaleY(1);
		}
	}
	@keyframes grow-x {
		to {
			transform: scaleX(1);
		}
	}
	@keyframes spin-in {
		from {
			opacity: 0;
			transform: rotate(-90deg) scale(0.6);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.rise,
		.pop,
		.grow,
		.grow-x,
		.spin-in,
		.word {
			animation: none;
			opacity: 1;
			transform: none;
		}
	}
</style>
