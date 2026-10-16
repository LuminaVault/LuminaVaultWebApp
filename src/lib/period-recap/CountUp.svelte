<script lang="ts">
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { shouldReduceMotion } from '#lib/motion.js';

	let {
		value,
		duration = 1400,
		delay = 250
	}: { value: number; duration?: number; delay?: number } = $props();

	const format = new Intl.NumberFormat('en-US');
	const tween = new Tween(0, { easing: cubicOut });

	$effect(() => {
		const target = value;
		if (shouldReduceMotion()) {
			void tween.set(target, { duration: 0 });
			return;
		}
		const timer = setTimeout(() => void tween.set(target, { duration }), delay);
		return () => clearTimeout(timer);
	});
</script>

<span class="tabular-nums" aria-hidden="true">{format.format(Math.round(tween.current))}</span><span
	class="sr-only">{format.format(value)}</span
>
