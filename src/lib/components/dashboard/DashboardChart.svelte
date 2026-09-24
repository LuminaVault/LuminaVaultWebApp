<script lang="ts">
	import { onMount } from 'svelte';
	import type { Chart as ChartClass, ChartConfiguration, ChartType } from 'chart.js';
	import { createLazyLoader } from '#lib/dashboard/lazy-loader.js';

	// chart.js was a static import, which put all 73 KB gz of it inside the
	// `/home` route node — parsed before the first card could paint. The type
	// imports above are erased at build time; only this dynamic import pulls
	// code, and only once the component is actually mounted. `createLazyLoader`
	// caches the resolved constructor (and shares one in-flight import across
	// concurrent calls), but does not cache a failure — a rejected import
	// (flaky network, blocked asset) is retried on the next call instead of
	// permanently disabling this chart.
	const loadChart = createLazyLoader(async (): Promise<typeof ChartClass> => {
		const {
			ArcElement,
			BarController,
			BarElement,
			CategoryScale,
			Chart,
			DoughnutController,
			Legend,
			LinearScale,
			LineController,
			LineElement,
			PointElement,
			Tooltip
		} = await import('chart.js');

		Chart.register(
			BarController,
			BarElement,
			LineController,
			LineElement,
			PointElement,
			ArcElement,
			DoughnutController,
			CategoryScale,
			LinearScale,
			Tooltip,
			Legend
		);

		return Chart;
	});

	let {
		type,
		data,
		options,
		ariaLabel
	}: {
		type: ChartType;
		data: ChartConfiguration['data'];
		options?: ChartConfiguration['options'];
		ariaLabel: string;
	} = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let chart: ChartClass | undefined;

	function reducedMotion(): boolean {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	// `render` is async now (chart.js loads lazily), so a props change that
	// arrives while an earlier render is still awaiting the import must not be
	// dropped, and two overlapping calls must never both end up creating a
	// chart on the same canvas. `renderToken` fixes both: each call claims the
	// next token, and only the call still holding the latest token when its
	// await resolves is allowed to build the chart — any call it superseded
	// simply no-ops, so the freshest inputs always win and the canvas only
	// ever receives one chart at a time.
	let renderToken = 0;

	async function render(
		chartType: ChartType,
		chartData: ChartConfiguration['data'],
		chartOptions: ChartConfiguration['options']
	) {
		const token = ++renderToken;
		const Chart = await loadChart();
		// A newer render call arrived while this one was loading — let it win.
		if (token !== renderToken) return;
		// The module can resolve after the component is torn down.
		if (!canvas) return;
		chart?.destroy();
		chart = new Chart(canvas, {
			type: chartType,
			data: chartData,
			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: reducedMotion() ? false : undefined,
				...chartOptions
			}
		});
	}

	onMount(() => {
		return () => chart?.destroy();
	});

	$effect(() => {
		// Read type/data/options unconditionally so this effect always depends
		// on them, even before the first render has produced a chart — the
		// `renderToken` guard in `render` (not a `chart` check here) is what
		// keeps concurrent calls from racing each other. This effect's first
		// run is also what performs the initial render; onMount no longer
		// duplicates it, so there is exactly one render call per mount.
		void render(type, data, options).catch((error) => {
			// Otherwise a failed chart.js import is a silent unhandled
			// rejection — the card just never gets a chart.
			console.error('Failed to load or render chart', error);
		});
	});
</script>

<div class="relative h-44 w-full">
	<canvas bind:this={canvas} aria-label={ariaLabel}></canvas>
</div>
