/**
 * The /brain page fills the window below the shell's header and stops at
 * <main>'s bottom padding, which on phones is what clears the dock. Measured,
 * not computed from fixed numbers: the header's height varies, and the shell
 * row is as tall as the sidebar, so filling <main> would run off screen.
 * `offsetTop` ignores the route's fly-in transform.
 */
export function fitHeight(pageEl: HTMLElement): void {
	let top = 0;
	for (let el: HTMLElement | null = pageEl; el; el = el.offsetParent as HTMLElement | null) {
		top += el.offsetTop;
	}
	const main = pageEl.closest('main');
	const bottom = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
	pageEl.style.setProperty('--brain-height', `${Math.max(0, window.innerHeight - top - bottom)}px`);
}

/**
 * Fits now and again whenever anything that moves or resizes the shell
 * around the page changes (a banner, a web font landing, the window).
 * Returns the cleanup.
 */
export function keepFitted(pageEl: HTMLElement): () => void {
	const fit = () => fitHeight(pageEl);
	const sizer = new ResizeObserver(fit);
	const main = pageEl.closest('main');
	if (main) {
		sizer.observe(main);
		if (main.parentElement) sizer.observe(main.parentElement);
	}
	window.addEventListener('resize', fit);
	fit();
	return () => {
		window.removeEventListener('resize', fit);
		sizer.disconnect();
	};
}
