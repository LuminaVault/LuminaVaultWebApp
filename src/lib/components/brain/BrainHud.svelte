<script lang="ts">
	// Floating identity + layer switch for the brain canvas. Pointer events are
	// off on the block so orbiting still works through the label; only the
	// toggle re-enables them.
	import type { BrainGraphMode } from '#lib/brain/graph-3d.js';

	let {
		mode,
		nodeCount,
		onModeChange
	}: {
		mode: BrainGraphMode;
		nodeCount: number;
		onModeChange: (mode: BrainGraphMode) => void;
	} = $props();

	const hint = $derived(
		mode === 'knowledge' ? 'select two nodes or an edge to explain' : 'tap to open'
	);
</script>

<div class="brain-hud">
	<span class="lv-kicker">Constellation / Live</span>
	<span class="brain-title">{mode === 'knowledge' ? 'Reasoning Graph' : 'Your Brain'}</span>
	{#if nodeCount > 0}
		<span class="brain-sub">{nodeCount} nodes · drag to orbit · {hint}</span>
	{/if}
	<div class="brain-mode" aria-label="Graph layer">
		<button
			type="button"
			aria-pressed={mode === 'knowledge'}
			class:active={mode === 'knowledge'}
			onclick={() => onModeChange('knowledge')}>Knowledge</button
		>
		<button
			type="button"
			aria-pressed={mode === 'memory'}
			class:active={mode === 'memory'}
			onclick={() => onModeChange('memory')}>Memories</button
		>
	</div>
</div>

<style>
	.brain-hud {
		position: absolute;
		top: 1rem;
		left: 1rem;
		z-index: 2;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		pointer-events: none;
	}
	.brain-title {
		font-family: var(--lv-font-display);
		font-size: 1.1rem;
		font-weight: 600;
		color: var(--lv-text-primary);
	}
	.brain-sub {
		font-size: 0.8rem;
		color: var(--lv-text-secondary);
	}
	.brain-mode {
		display: flex;
		gap: 0.25rem;
		margin-top: 0.55rem;
		padding: 0.2rem;
		width: fit-content;
		border: 1px solid var(--border);
		border-radius: 0.65rem;
		background: color-mix(in oklab, var(--background) 82%, transparent);
		backdrop-filter: blur(12px);
		-webkit-backdrop-filter: blur(12px);
		pointer-events: auto;
	}
	.brain-mode button {
		border: 0;
		border-radius: 0.45rem;
		background: transparent;
		padding: 0.35rem 0.55rem;
		color: var(--lv-text-secondary);
		font-size: 0.72rem;
		cursor: pointer;
		transition:
			background var(--lv-motion-fast) ease,
			color var(--lv-motion-fast) ease;
	}
	.brain-mode button:hover:not(.active) {
		color: var(--lv-text-primary);
	}
	.brain-mode button.active {
		background: var(--primary);
		color: var(--primary-foreground);
	}
	.brain-mode button:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
	}
</style>
