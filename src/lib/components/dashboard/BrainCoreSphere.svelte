<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/env';
	import { cssVar } from '#lib/theme/css-var.js';

	let {
		size = 200,
		label = 'Brain core preview'
	}: {
		size?: number;
		label?: string;
	} = $props();

	let canvas: HTMLCanvasElement | null = $state(null);

	onMount(() => {
		if (!browser || !canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const prefersReduced =
			typeof window.matchMedia === 'function' &&
			window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		let raf = 0;
		let disposed = false;

		const resize = () => {
			if (!canvas) return;
			canvas.width = size * dpr;
			canvas.height = size * dpr;
			canvas.style.width = `${size}px`;
			canvas.style.height = `${size}px`;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		resize();

		const primary = cssVar('--lv-primary-rgb', '101 220 229');
		const accent = cssVar('--lv-accent-rgb', '216 174 126');

		const draw = (t: number) => {
			if (!canvas || disposed) return;
			const w = size;
			const h = size;
			const cx = w / 2;
			const cy = h / 2;
			const radius = Math.min(w, h) * 0.38;
			const time = prefersReduced ? 0 : t / 1000;

			ctx.clearRect(0, 0, w, h);

			// Outer glow
			const glow = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.4);
			glow.addColorStop(0, `rgb(${primary} / 0.35)`);
			glow.addColorStop(0.45, `rgb(${accent} / 0.12)`);
			glow.addColorStop(1, 'rgba(0,0,0,0)');
			ctx.fillStyle = glow;
			ctx.beginPath();
			ctx.arc(cx, cy, radius * 1.35, 0, Math.PI * 2);
			ctx.fill();

			// Rings
			for (let i = 0; i < 4; i++) {
				const r = radius * (0.45 + i * 0.18);
				ctx.strokeStyle = `rgb(${primary} / ${0.18 + i * 0.05})`;
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.arc(cx, cy, r, 0, Math.PI * 2);
				ctx.stroke();
			}

			// Orbiting nodes
			const nodeCount = 28;
			for (let i = 0; i < nodeCount; i++) {
				const angle = (i / nodeCount) * Math.PI * 2 + time * (0.25 + (i % 5) * 0.03);
				const orbit = radius * (0.55 + 0.35 * Math.sin(i * 0.7 + time * 0.4));
				const x = cx + Math.cos(angle) * orbit;
				const y = cy + Math.sin(angle) * orbit * 0.72;
				const nodeR = i % 4 === 0 ? 3.2 : 2.0;
				const alpha = 0.55 + 0.35 * Math.sin(time + i);
				ctx.fillStyle = `rgb(${primary} / ${alpha})`;
				ctx.beginPath();
				ctx.arc(x, y, nodeR, 0, Math.PI * 2);
				ctx.fill();
			}

			// Core
			const coreR = radius * 0.22;
			const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
			core.addColorStop(0, 'rgba(255,255,255,0.9)');
			core.addColorStop(0.45, `rgb(${primary} / 0.9)`);
			core.addColorStop(1, `rgb(${accent} / 0.5)`);
			ctx.fillStyle = core;
			ctx.beginPath();
			ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
			ctx.fill();

			if (!prefersReduced) {
				raf = requestAnimationFrame(draw);
			}
		};

		draw(performance.now());

		return () => {
			disposed = true;
			cancelAnimationFrame(raf);
		};
	});
</script>

<canvas bind:this={canvas} role="img" aria-label={label} class="block"></canvas>
