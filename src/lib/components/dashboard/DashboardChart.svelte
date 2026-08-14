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

	function render() {
		if (!canvas) return;
		chart?.destroy();
		chart = new Chart(canvas, {
			type,
			data,
			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: reducedMotion() ? false : undefined,
				...options
			}
		});
	}

	onMount(() => {
		render();
		return () => chart?.destroy();
	});

	$effect(() => {
		type;
		data;
		options;
		if (chart) render();
	});
</script>

<div class="relative h-44 w-full">
	<canvas bind:this={canvas} aria-label={ariaLabel}></canvas>
</div>
