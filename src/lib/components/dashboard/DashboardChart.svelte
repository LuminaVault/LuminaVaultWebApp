<script lang="ts">
	import { onMount } from 'svelte';
	import {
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
		Tooltip,
		type ChartConfiguration,
		type ChartType
	} from 'chart.js';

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
	let chart: Chart | undefined;

	function reducedMotion(): boolean {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	// The chart inputs are passed in rather than closed over, so the `$effect`
	// below subscribes to them by reading them at the call site. Reading them
	// here instead would make the effect's dependencies invisible.
	function render(
		chartType: ChartType,
		chartData: ChartConfiguration['data'],
		chartOptions: ChartConfiguration['options']
	) {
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
		render(type, data, options);
		return () => chart?.destroy();
	});

	$effect(() => {
		if (chart) render(type, data, options);
	});
</script>

<div class="relative h-44 w-full">
	<canvas bind:this={canvas} aria-label={ariaLabel}></canvas>
</div>
