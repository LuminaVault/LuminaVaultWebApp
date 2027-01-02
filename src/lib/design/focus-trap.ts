const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside `node` and closes on Escape. Restores the previous focus. */
export function trapFocus(node: HTMLElement, params: { onEscape: () => void }) {
	const previously = document.activeElement instanceof HTMLElement ? document.activeElement : null;

	function items() {
		return [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
			(el) => !el.hasAttribute('disabled') && el.tabIndex !== -1
		);
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			params.onEscape();
			return;
		}
		if (event.key !== 'Tab') return;
		const list = items();
		if (list.length === 0) {
			event.preventDefault();
			node.focus();
			return;
		}
		const first = list[0];
		const last = list[list.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}

	if (!node.hasAttribute('tabindex')) node.tabIndex = -1;
	node.addEventListener('keydown', onKey);
	queueMicrotask(() => {
		const preferred = node.querySelector<HTMLElement>('[data-autofocus]');
		(preferred ?? items()[0] ?? node).focus();
	});

	return {
		destroy() {
			node.removeEventListener('keydown', onKey);
			previously?.focus();
		}
	};
}
