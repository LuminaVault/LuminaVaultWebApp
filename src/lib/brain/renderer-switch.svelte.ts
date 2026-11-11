import { untrack } from 'svelte';
import type { GraphRenderer, GraphTheme, RendererEvents, RendererFactory } from './renderer';

export type RendererView = '2d' | '3d';

/** What the status region says once a switch has happened. */
export const SWITCH_NOTES: Record<RendererView, string> = {
	'3d': 'Showing the 3D constellation',
	'2d': 'Showing the 2D graph'
};

export type RendererSwitchOptions = {
	create2D: RendererFactory;
	/** Resolves the 3D factory; rejects when this device cannot draw it. */
	load3D?: () => Promise<RendererFactory>;
	/** 3D could not be shown and 2D is on screen. Called once per failed attempt. */
	onUnavailable: () => void;
	/** A different renderer took over the canvas (not called for the first one). */
	onSwap?: (view: RendererView) => void;
};

/**
 * The constellation needs WebGL 2. That is asked first, so a device without
 * it does not download three.js only to fail; the factory can still throw.
 */
export async function load3DRenderer(): Promise<RendererFactory> {
	if (!canDrawWebGL()) throw new Error('No WebGL 2');
	return (await import('./render-3d')).create3DRenderer;
}

function canDrawWebGL(): boolean {
	try {
		const gl = document.createElement('canvas').getContext('webgl2');
		gl?.getExtension('WEBGL_lose_context')?.loseContext();
		return gl !== null;
	} catch {
		return false;
	}
}

/**
 * Which renderer draws /brain. One exists at a time, in one host. The 3D code
 * is loaded the first time it is asked for, and until it arrives whatever is
 * on screen stays there. Every `show` takes a new token, so a load that lands
 * after the user changed their mind, or after `destroy`, is dropped.
 */
export class RendererSwitch {
	/** The renderer on screen; null before the first, during a swap and after `destroy`. */
	current = $state.raw<GraphRenderer | null>(null);
	/** True while the 3D code is on its way. */
	loading = $state(false);
	/** True once there is a host to draw in. */
	attached = $state(false);
	/** The theme `current` was created with, so the page need not hand it over again. */
	createdWith: GraphTheme | null = null;

	#options: RendererSwitchOptions;
	#shown: RendererView | null = null;
	#token = 0;
	#host: HTMLElement | null = null;
	#theme: () => GraphTheme = () => {
		throw new Error('RendererSwitch used before attach');
	};
	#events: RendererEvents | null = null;

	constructor(options: RendererSwitchOptions) {
		this.#options = options;
	}

	attach(host: HTMLElement, theme: () => GraphTheme, events: RendererEvents): void {
		this.#host = host;
		this.#theme = theme;
		this.#events = events;
		this.attached = true;
	}

	async show(view: RendererView): Promise<void> {
		const token = ++this.#token;
		if (!this.#host) return;
		if (view === this.#shown) {
			this.loading = false;
			return;
		}
		if (view === '2d') {
			this.loading = false;
			this.#install(this.#options.create2D, '2d', true);
			return;
		}
		this.loading = true;
		let factory: RendererFactory | null;
		try {
			factory = await (this.#options.load3D ?? load3DRenderer)();
		} catch {
			factory = null;
		}
		if (token !== this.#token) return;
		this.loading = false;
		if (factory && this.#install(factory, '3d', true)) return;
		if (this.#shown !== '2d') this.#install(this.#options.create2D, '2d', false);
		this.#options.onUnavailable();
	}

	/**
	 * Shows whatever `view` returns, now and whenever it changes, once there
	 * is a host. Call while a component initialises: it makes an effect.
	 */
	follow(view: () => RendererView): void {
		$effect(() => {
			const next = view();
			if (this.attached) untrack(() => void this.show(next));
		});
	}

	/** Destroys what is on screen and drops any load still on its way. */
	destroy(): void {
		this.#token++;
		this.loading = false;
		this.#retire();
		this.#host = null;
		this.attached = false;
	}

	/** The old renderer goes first: both restyle and count frames on the same host. */
	#install(factory: RendererFactory, view: RendererView, announce: boolean): boolean {
		const host = this.#host;
		const events = this.#events;
		if (!host || !events) return false;
		const swap = this.#retire() && announce;
		const theme = this.#theme();
		const position = host.style.position;
		let made: GraphRenderer;
		try {
			made = factory(host, theme, events);
		} catch {
			// A factory that throws half way (no WebGL context) can leave its
			// canvas behind; the host is empty again before 2D takes it.
			host.replaceChildren();
			host.style.position = position;
			delete host.dataset.draws;
			return false;
		}
		this.createdWith = theme;
		this.#shown = view;
		this.current = made;
		if (swap) this.#options.onSwap?.(view);
		return true;
	}

	/**
	 * Destroys what is on screen, whatever comes next (a swap, a fallback,
	 * unmount). The point under the pointer belonged to that canvas, so the
	 * hover is cleared through the event a renderer would send. Returns
	 * whether there was a renderer.
	 */
	#retire(): boolean {
		const old = this.current;
		if (!old) return false;
		this.current = null;
		this.#shown = null;
		old.destroy();
		this.#events?.onHover(null);
		return true;
	}
}
