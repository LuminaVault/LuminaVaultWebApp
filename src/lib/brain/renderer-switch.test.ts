import { describe, expect, it, vi } from 'vitest';
import type { GraphRenderer, GraphTheme, RendererEvents, RendererFactory } from './renderer';
import { RendererSwitch, type RendererView } from './renderer-switch.svelte';

type Fake = GraphRenderer & { view: RendererView; destroyed: boolean; calls: string[] };

const theme = { background: 'dark' } as unknown as GraphTheme;
const events: RendererEvents = {
	onNodeClick: () => {},
	onNodeOpen: () => {},
	onBackgroundClick: () => {},
	onHover: () => {}
};

/** Enough of a host for the switch: it only ever clears what a failed factory left. */
function fakeHost(replaceChildren = vi.fn<() => void>()): HTMLElement {
	return {
		replaceChildren,
		dataset: {} as DOMStringMap,
		style: { position: '' }
	} as unknown as HTMLElement;
}

function fakeFactory(view: RendererView, made: Fake[]): RendererFactory {
	return () => {
		const calls: string[] = [];
		const fail = (name: string) => () => {
			if (r.destroyed) throw new Error(`${name} on a destroyed ${view} renderer`);
			calls.push(name);
		};
		const r: Fake = {
			view,
			destroyed: false,
			calls,
			setData: fail('setData'),
			setHighlight: fail('setHighlight'),
			setTheme: fail('setTheme'),
			centreOn: fail('centreOn'),
			positionOf: () => null,
			resize: fail('resize'),
			destroy: () => {
				if (r.destroyed) throw new Error('destroyed twice');
				r.destroyed = true;
			}
		};
		made.push(r);
		return r;
	};
}

/** A 3D loader the test resolves or rejects by hand. */
function deferredLoader() {
	const pending: { resolve: (f: RendererFactory) => void; reject: (e: unknown) => void }[] = [];
	const load = vi.fn(
		() =>
			new Promise<RendererFactory>((resolve, reject) => {
				pending.push({ resolve, reject });
			})
	);
	return { load, pending };
}

function setup() {
	const made: Fake[] = [];
	const loader = deferredLoader();
	const onUnavailable = vi.fn();
	const onSwap = vi.fn();
	const replaceChildren = vi.fn<() => void>();
	const host = fakeHost(replaceChildren);
	const s = new RendererSwitch({
		create2D: fakeFactory('2d', made),
		load3D: loader.load,
		onUnavailable,
		onSwap
	});
	s.attach(host, () => theme, events);
	return { s, made, loader, onUnavailable, onSwap, replaceChildren };
}

const flush = () =>
	new Promise((r) => {
		setTimeout(r, 0);
	});

describe('RendererSwitch', () => {
	it('does nothing before it has a host', async () => {
		const made: Fake[] = [];
		const s = new RendererSwitch({
			create2D: fakeFactory('2d', made),
			load3D: () => Promise.resolve(fakeFactory('3d', made)),
			onUnavailable: () => {}
		});
		expect(s.attached).toBe(false);
		await s.show('2d');
		expect(made).toHaveLength(0);
		expect(s.current).toBeNull();
	});

	it('creates 2D at once, with the theme it was given', async () => {
		const made: Fake[] = [];
		const create2D = vi.fn(fakeFactory('2d', made));
		const s = new RendererSwitch({ create2D, load3D: vi.fn(), onUnavailable: () => {} });
		const host = fakeHost();
		s.attach(host, () => theme, events);
		void s.show('2d');
		expect(create2D).toHaveBeenCalledWith(host, theme, events);
		expect(s.current).toBe(made[0]);
		expect(s.createdWith).toBe(theme);
		expect(s.loading).toBe(false);
	});

	it('asking for the view on screen again creates nothing', async () => {
		const { s, made, onSwap } = setup();
		await s.show('2d');
		await s.show('2d');
		expect(made).toHaveLength(1);
		expect(onSwap).not.toHaveBeenCalled();
	});

	it('keeps 2D on screen while 3D loads, then swaps and destroys 2D', async () => {
		const { s, made, loader, onSwap } = setup();
		await s.show('2d');
		const shown = s.show('3d');
		expect(s.loading).toBe(true);
		expect(s.current).toBe(made[0]);
		expect(made[0].destroyed).toBe(false);

		loader.pending[0].resolve(fakeFactory('3d', made));
		await shown;
		expect(s.loading).toBe(false);
		expect(made[0].destroyed).toBe(true);
		expect(made[1].view).toBe('3d');
		expect(s.current).toBe(made[1]);
		expect(onSwap).toHaveBeenCalledExactlyOnceWith('3d');
	});

	it('the old renderer is destroyed before the new one is created in the same host', async () => {
		const order: string[] = [];
		const made: Fake[] = [];
		const s = new RendererSwitch({
			create2D: (...args) => {
				order.push('create 2d');
				const r = fakeFactory('2d', made)(...args);
				const destroy = r.destroy.bind(r);
				r.destroy = () => {
					order.push('destroy 2d');
					destroy();
				};
				return r;
			},
			load3D:
				async () =>
				(...args) => {
					order.push('create 3d');
					return fakeFactory('3d', made)(...args);
				},
			onUnavailable: () => {}
		});
		s.attach(fakeHost(), () => theme, events);
		await s.show('2d');
		await s.show('3d');
		expect(order).toEqual(['create 2d', 'destroy 2d', 'create 3d']);
	});

	it('discards a 3D load that lands after the user went back to 2D', async () => {
		const { s, made, loader, onUnavailable, onSwap } = setup();
		await s.show('2d');
		const late = s.show('3d');
		await s.show('2d');
		expect(s.loading).toBe(false);

		loader.pending[0].resolve(fakeFactory('3d', made));
		await late;
		expect(made).toHaveLength(1);
		expect(s.current).toBe(made[0]);
		expect(made[0].destroyed).toBe(false);
		expect(onUnavailable).not.toHaveBeenCalled();
		expect(onSwap).not.toHaveBeenCalled();
	});

	it('only the latest of two 3D loads is used', async () => {
		const { s, made, loader } = setup();
		await s.show('2d');
		const first = s.show('3d');
		await s.show('2d');
		const second = s.show('3d');
		loader.pending[1].resolve(fakeFactory('3d', made));
		await second;
		loader.pending[0].resolve(fakeFactory('3d', made));
		await first;
		expect(made.map((r) => r.view)).toEqual(['2d', '3d']);
		expect(s.current).toBe(made[1]);
	});

	it('a late load failure after going back to 2D says nothing', async () => {
		const { s, loader, onUnavailable } = setup();
		await s.show('2d');
		const late = s.show('3d');
		await s.show('2d');
		loader.pending[0].reject(new Error('offline'));
		await late;
		expect(onUnavailable).not.toHaveBeenCalled();
	});

	it('a failed load leaves 2D on screen and reports once', async () => {
		const { s, made, loader, onUnavailable, onSwap } = setup();
		await s.show('2d');
		const shown = s.show('3d');
		loader.pending[0].reject(new Error('chunk failed'));
		await shown;
		expect(s.loading).toBe(false);
		expect(s.current).toBe(made[0]);
		expect(made[0].destroyed).toBe(false);
		expect(onUnavailable).toHaveBeenCalledTimes(1);
		expect(onSwap).not.toHaveBeenCalled();
		// The page then asks for 2D, which is already on screen.
		await s.show('2d');
		expect(made).toHaveLength(1);
	});

	it('a 3D factory that throws (no WebGL) puts a clean 2D back and reports once', async () => {
		const { s, made, loader, onUnavailable, onSwap, replaceChildren } = setup();
		await s.show('2d');
		const shown = s.show('3d');
		loader.pending[0].resolve(() => {
			throw new Error('Error creating WebGL context.');
		});
		await shown;
		expect(made[0].destroyed).toBe(true);
		expect(made).toHaveLength(2);
		expect(made[1].view).toBe('2d');
		expect(s.current).toBe(made[1]);
		expect(replaceChildren).toHaveBeenCalled();
		expect(onUnavailable).toHaveBeenCalledTimes(1);
		expect(onSwap).not.toHaveBeenCalled();
	});

	it('a deep link to 3D draws nothing until 3D arrives, and does not announce a swap', async () => {
		const { s, made, loader, onSwap } = setup();
		const shown = s.show('3d');
		expect(s.current).toBeNull();
		expect(s.loading).toBe(true);
		loader.pending[0].resolve(fakeFactory('3d', made));
		await shown;
		expect(made.map((r) => r.view)).toEqual(['3d']);
		expect(onSwap).not.toHaveBeenCalled();
	});

	it('a deep link to 3D that fails falls back to 2D', async () => {
		const { s, made, loader, onUnavailable } = setup();
		const shown = s.show('3d');
		loader.pending[0].reject(new Error('offline'));
		await shown;
		expect(made.map((r) => r.view)).toEqual(['2d']);
		expect(s.current).toBe(made[0]);
		expect(onUnavailable).toHaveBeenCalledTimes(1);
	});

	it('going back to 2D during a deep-linked 3D load creates 2D at once', async () => {
		const { s, made, loader } = setup();
		const late = s.show('3d');
		await s.show('2d');
		expect(made.map((r) => r.view)).toEqual(['2d']);
		loader.pending[0].resolve(fakeFactory('3d', made));
		await late;
		expect(made.map((r) => r.view)).toEqual(['2d']);
	});

	it('3D back to 2D swaps and announces 2D', async () => {
		const { s, made, loader, onSwap } = setup();
		await s.show('2d');
		const shown = s.show('3d');
		loader.pending[0].resolve(fakeFactory('3d', made));
		await shown;
		await s.show('2d');
		expect(made.map((r) => [r.view, r.destroyed])).toEqual([
			['2d', true],
			['3d', true],
			['2d', false]
		]);
		expect(onSwap).toHaveBeenLastCalledWith('2d');
	});

	it('destroy() destroys what is on screen and drops a pending load', async () => {
		const { s, made, loader, onUnavailable } = setup();
		await s.show('2d');
		const late = s.show('3d');
		s.destroy();
		expect(made[0].destroyed).toBe(true);
		expect(s.current).toBeNull();
		expect(s.loading).toBe(false);
		loader.pending[0].resolve(fakeFactory('3d', made));
		await late;
		await flush();
		expect(made).toHaveLength(1);
		expect(onUnavailable).not.toHaveBeenCalled();
		// Nothing can be shown after destroy.
		await s.show('2d');
		expect(made).toHaveLength(1);
	});

	it('a swap clears the hover, through the same event a renderer sends', async () => {
		const made: Fake[] = [];
		const onHover = vi.fn();
		const s = new RendererSwitch({
			create2D: fakeFactory('2d', made),
			load3D: async () => fakeFactory('3d', made),
			onUnavailable: () => {}
		});
		s.attach(fakeHost(), () => theme, { ...events, onHover });
		await s.show('2d');
		expect(onHover).not.toHaveBeenCalled();
		await s.show('3d');
		expect(onHover).toHaveBeenCalledExactlyOnceWith(null);
	});

	it('a 3D factory that throws still clears the hover of the 2D it retired', async () => {
		const made: Fake[] = [];
		const onHover = vi.fn();
		const onSwap = vi.fn();
		const s = new RendererSwitch({
			create2D: fakeFactory('2d', made),
			load3D: async () => () => {
				throw new Error('Error creating WebGL context.');
			},
			onUnavailable: () => {},
			onSwap
		});
		s.attach(fakeHost(), () => theme, { ...events, onHover });
		await s.show('2d');
		await s.show('3d');
		expect(made[0].destroyed).toBe(true);
		expect(onHover).toHaveBeenCalledWith(null);
		// Clearing the hover is not an announcement.
		expect(onSwap).not.toHaveBeenCalled();
	});

	it('creates with the theme current at creation time', async () => {
		const made: Fake[] = [];
		let t = theme;
		const create2D = vi.fn(fakeFactory('2d', made));
		const three = vi.fn(fakeFactory('3d', made));
		const s = new RendererSwitch({
			create2D,
			load3D: async () => three,
			onUnavailable: () => {}
		});
		s.attach(fakeHost(), () => t, events);
		await s.show('2d');
		const light = { background: 'light' } as unknown as GraphTheme;
		t = light;
		await s.show('3d');
		expect(three.mock.calls[0][1]).toBe(light);
		expect(s.createdWith).toBe(light);
	});
});
