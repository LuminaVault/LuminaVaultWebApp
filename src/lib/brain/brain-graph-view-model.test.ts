import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import type { BrainGraph, GraphRequest } from './brain-api';

const request = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request } }
}));

const { BrainGraphViewModel } = await import('./brain-graph-view-model.svelte');

const graph: BrainGraph = {
	generatedAt: '2026-11-11T00:00:00Z',
	truncated: false,
	vaults: [{ id: 'V1', name: 'Personal', personal: true }],
	nodes: [{ id: 'N1', kind: 'note', label: 'One', weight: 0 }],
	edges: []
};
const other: BrainGraph = { ...graph, nodes: [] };
const all: GraphRequest = { vaults: null, focus: null, depth: 1, similar: false };
const focused: GraphRequest = { ...all, focus: 'ABC' };

function httpError(status: number) {
	return APIError.httpError(status, new Uint8Array());
}

describe('BrainGraphViewModel', () => {
	beforeEach(() => {
		request.mockReset();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('starts loading and ends loaded after a successful load', async () => {
		request.mockResolvedValue(graph);
		const vm = new BrainGraphViewModel();
		expect(vm.state.status).toBe('loading');
		await vm.load(all);
		expect(vm.state).toEqual({ status: 'loaded', graph });
		expect(vm.refreshing).toBe(false);
		expect(vm.request).toEqual(all);
		expect(request).toHaveBeenCalledWith(
			'/v1/brain/graph?links=link%2Csource%2Ctag%2Cauthor%2Centity%2Cspace&limit=800',
			expect.anything()
		);
	});

	it('keeps the graph, sets rateLimited and asks once on a 429', async () => {
		request.mockResolvedValueOnce(graph);
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		const before = vm.state;
		request.mockRejectedValueOnce(APIError.rateLimited(30));
		await vm.load({ ...all, similar: true });
		expect(vm.state).toBe(before);
		expect(vm.rateLimited).toBe(true);
		expect(vm.refreshing).toBe(false);
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('clears rateLimited on the next success', async () => {
		request.mockRejectedValueOnce(APIError.rateLimited(null));
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		expect(vm.rateLimited).toBe(true);
		request.mockResolvedValueOnce(graph);
		await vm.load(all);
		expect(vm.rateLimited).toBe(false);
		expect(vm.state.status).toBe('loaded');
	});

	it('fails with a friendly message on a 429 when no graph is shown', async () => {
		request.mockRejectedValueOnce(APIError.rateLimited(null));
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		expect(vm.state.status).toBe('failed');
		expect(vm.state.status === 'failed' && vm.state.message).toBeTruthy();
		expect(vm.rateLimited).toBe(true);
		expect(request).toHaveBeenCalledTimes(1);
	});

	it('keeps the graph and sets refreshError when a refetch fails', async () => {
		request.mockResolvedValueOnce(graph);
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		expect(vm.refreshError).toBeNull();
		const before = vm.state;
		request.mockRejectedValueOnce(httpError(500));
		await vm.load({ ...all, similar: true });
		expect(vm.state).toBe(before);
		expect(vm.refreshError).toBeTruthy();
		expect(vm.refreshing).toBe(false);
		expect(vm.rateLimited).toBe(false);
		request.mockResolvedValueOnce(other);
		await vm.load(all);
		expect(vm.refreshError).toBeNull();
		expect(vm.state).toEqual({ status: 'loaded', graph: other });
	});

	it('still fails a first load that errors, without a refreshError', async () => {
		request.mockRejectedValueOnce(httpError(500));
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		expect(vm.state.status).toBe('failed');
		expect(vm.refreshError).toBeNull();
	});

	it('reports missing-focus on a 404 with a focus set even over a shown graph', async () => {
		request.mockResolvedValueOnce(graph);
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		request.mockRejectedValueOnce(httpError(404));
		await vm.load(focused);
		expect(vm.state).toEqual({ status: 'missing-focus' });
		expect(vm.refreshError).toBeNull();
	});

	it('reports missing-focus on a 404 with a focus set', async () => {
		request.mockRejectedValueOnce(httpError(404));
		const vm = new BrainGraphViewModel();
		await vm.load(focused);
		expect(vm.state).toEqual({ status: 'missing-focus' });
	});

	it('fails on a 404 without a focus', async () => {
		request.mockRejectedValueOnce(httpError(404));
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		expect(vm.state.status).toBe('failed');
	});

	it('flags refreshing while a refetch runs over a shown graph', async () => {
		request.mockResolvedValueOnce(graph);
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		let release!: (g: BrainGraph) => void;
		request.mockReturnValueOnce(
			new Promise<BrainGraph>((r) => {
				release = r;
			})
		);
		const pending = vm.load(focused);
		expect(vm.refreshing).toBe(true);
		expect(vm.state.status).toBe('loaded');
		release(other);
		await pending;
		expect(vm.refreshing).toBe(false);
		expect(vm.state).toEqual({ status: 'loaded', graph: other });
	});

	it('coalesces three schedule calls inside 400 ms into one request', async () => {
		vi.useFakeTimers();
		request.mockResolvedValue(graph);
		const vm = new BrainGraphViewModel();
		vm.schedule({ ...all, depth: 1 });
		await vi.advanceTimersByTimeAsync(100);
		vm.schedule({ ...all, depth: 2 });
		await vi.advanceTimersByTimeAsync(100);
		vm.schedule({ ...focused, depth: 3 });
		expect(request).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(400);
		expect(request).toHaveBeenCalledTimes(1);
		expect(request.mock.calls[0][0]).toContain('focus=ABC&depth=3');
		expect(vm.request).toEqual({ ...focused, depth: 3 });
	});

	it('remembers the request behind the graph on screen, not one that failed', async () => {
		request.mockResolvedValueOnce(graph);
		const vm = new BrainGraphViewModel();
		expect(vm.loaded).toBeNull();
		await vm.load(all);
		expect(vm.loaded).toEqual(all);
		request.mockRejectedValueOnce(APIError.rateLimited(null));
		await vm.load({ ...all, similar: true });
		expect(vm.request).toEqual({ ...all, similar: true });
		expect(vm.loaded).toEqual(all);
	});

	it('cancel drops a scheduled load', async () => {
		vi.useFakeTimers();
		const vm = new BrainGraphViewModel();
		vm.schedule(all);
		vm.cancel();
		await vi.advanceTimersByTimeAsync(1000);
		expect(request).not.toHaveBeenCalled();
	});

	it('dispose cancels a pending debounce', async () => {
		vi.useFakeTimers();
		const vm = new BrainGraphViewModel();
		vm.schedule(all);
		vm.dispose();
		await vi.advanceTimersByTimeAsync(1000);
		expect(request).not.toHaveBeenCalled();
	});

	it('ignores a response that arrives after a newer request started', async () => {
		let releaseFirst!: (g: BrainGraph) => void;
		request.mockReturnValueOnce(
			new Promise<BrainGraph>((r) => {
				releaseFirst = r;
			})
		);
		request.mockResolvedValueOnce(other);
		const vm = new BrainGraphViewModel();
		const first = vm.load(all);
		await vm.load(focused);
		expect(vm.state).toEqual({ status: 'loaded', graph: other });
		releaseFirst(graph);
		await first;
		expect(vm.state).toEqual({ status: 'loaded', graph: other });
		expect(vm.request).toEqual(focused);
	});

	it('passes an abort signal and aborts a superseded request', async () => {
		const signals: AbortSignal[] = [];
		request.mockImplementation(
			(_url: string, options: { signal: AbortSignal }) =>
				new Promise((resolve) => {
					signals.push(options.signal);
					if (signals.length === 2) resolve(graph);
				})
		);
		const vm = new BrainGraphViewModel();
		void vm.load(all);
		await vm.load(focused);
		expect(signals).toHaveLength(2);
		expect(signals[0].aborted).toBe(true);
		expect(signals[1].aborted).toBe(false);
	});

	it('keeps the HTTP status of a failed load', async () => {
		request.mockRejectedValueOnce(httpError(403));
		const vm = new BrainGraphViewModel();
		await vm.load({ ...all, vaults: ['V9'] });
		expect(vm.state.status === 'failed' && vm.state.code).toBe(403);
	});

	it('clears rateLimited after a later request that fails with something else', async () => {
		request.mockResolvedValueOnce(graph);
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		request.mockRejectedValueOnce(APIError.rateLimited(null));
		await vm.load(focused);
		expect(vm.rateLimited).toBe(true);
		request.mockRejectedValueOnce(httpError(500));
		await vm.load({ ...all, similar: true });
		expect(vm.rateLimited).toBe(false);
		expect(vm.refreshError).toBeTruthy();
	});

	it('load cancels a pending schedule', async () => {
		vi.useFakeTimers();
		request.mockResolvedValue(graph);
		const vm = new BrainGraphViewModel();
		vm.schedule(focused);
		await vm.load(all);
		await vi.advanceTimersByTimeAsync(1000);
		expect(request).toHaveBeenCalledTimes(1);
		expect(vm.loaded).toEqual(all);
	});

	it('a superseding load keeps refreshing true until the newest lands', async () => {
		request.mockResolvedValueOnce(graph);
		const vm = new BrainGraphViewModel();
		await vm.load(all);
		let releaseB!: (g: BrainGraph) => void;
		let releaseC!: (g: BrainGraph) => void;
		request.mockReturnValueOnce(
			new Promise<BrainGraph>((r) => {
				releaseB = r;
			})
		);
		request.mockReturnValueOnce(
			new Promise<BrainGraph>((r) => {
				releaseC = r;
			})
		);
		const b = vm.load(focused);
		const c = vm.load({ ...all, similar: true });
		releaseB(other);
		await b;
		expect(vm.refreshing).toBe(true);
		expect(vm.state).toEqual({ status: 'loaded', graph });
		releaseC(other);
		await c;
		expect(vm.refreshing).toBe(false);
		expect(vm.loaded).toEqual({ ...all, similar: true });
	});

	it('dispose drops a response that is in flight', async () => {
		let release!: (g: BrainGraph) => void;
		request.mockReturnValueOnce(
			new Promise<BrainGraph>((r) => {
				release = r;
			})
		);
		const vm = new BrainGraphViewModel();
		const pending = vm.load(all);
		vm.dispose();
		release(graph);
		await pending;
		expect(vm.state).toEqual({ status: 'loading' });
		expect(vm.loaded).toBeNull();
		expect(vm.knownVaults).toEqual([]);
	});

	describe('sync', () => {
		it('loads the first request at once', async () => {
			vi.useFakeTimers();
			request.mockResolvedValue(graph);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			expect(request).toHaveBeenCalledTimes(1);
			await vi.advanceTimersByTimeAsync(0);
			expect(vm.state.status).toBe('loaded');
		});

		it('debounces every later request by 400 ms', async () => {
			vi.useFakeTimers();
			request.mockResolvedValue(graph);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(0);
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(399);
			expect(request).toHaveBeenCalledTimes(1);
			await vi.advanceTimersByTimeAsync(1);
			expect(request).toHaveBeenCalledTimes(2);
			expect(vm.loaded).toEqual(focused);
		});

		it('going back to the graph on screen cancels the pending request and asks nothing', async () => {
			vi.useFakeTimers();
			request.mockResolvedValue(graph);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(0);
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(100);
			vm.sync({ ...all });
			await vi.advanceTimersByTimeAsync(1000);
			expect(request).toHaveBeenCalledTimes(1);
			expect(vm.stale).toBe(false);
		});

		it('fetches the full graph again after a focus 404 over it (P2)', async () => {
			vi.useFakeTimers();
			request.mockResolvedValueOnce(graph);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(0);
			expect(vm.state.status).toBe('loaded');
			request.mockRejectedValueOnce(httpError(404));
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(400);
			expect(vm.state).toEqual({ status: 'missing-focus' });
			request.mockResolvedValueOnce(other);
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(400);
			expect(request).toHaveBeenCalledTimes(3);
			expect(vm.state).toEqual({ status: 'loaded', graph: other });
			expect(vm.loaded).toEqual(all);
		});

		it('fetches the same request again after a failed first load', async () => {
			vi.useFakeTimers();
			request.mockRejectedValueOnce(httpError(500));
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(0);
			expect(vm.state.status).toBe('failed');
			request.mockResolvedValueOnce(graph);
			vm.sync({ ...all });
			await vi.advanceTimersByTimeAsync(400);
			expect(request).toHaveBeenCalledTimes(2);
			expect(vm.state.status).toBe('loaded');
		});

		it('does not send the first request again while it is still loading', async () => {
			vi.useFakeTimers();
			let resolve: (g: BrainGraph) => void = () => {};
			request.mockReturnValueOnce(
				new Promise<BrainGraph>((r) => {
					resolve = r;
				})
			);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			vm.sync({ ...all });
			await vi.advanceTimersByTimeAsync(1000);
			expect(request).toHaveBeenCalledTimes(1);
			resolve(graph);
			await vi.advanceTimersByTimeAsync(0);
			expect(vm.state).toEqual({ status: 'loaded', graph });
			expect(vm.loaded).toEqual(all);
		});

		it('does not send a refetch again while it is in flight', async () => {
			vi.useFakeTimers();
			request.mockResolvedValueOnce(graph);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(0);
			let resolve: (g: BrainGraph) => void = () => {};
			request.mockReturnValueOnce(
				new Promise<BrainGraph>((r) => {
					resolve = r;
				})
			);
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(400);
			expect(request).toHaveBeenCalledTimes(2);
			expect(vm.refreshing).toBe(true);
			vm.sync({ ...focused });
			await vi.advanceTimersByTimeAsync(1000);
			expect(request).toHaveBeenCalledTimes(2);
			resolve(other);
			await vi.advanceTimersByTimeAsync(0);
			expect(vm.loaded).toEqual(focused);
			expect(vm.refreshing).toBe(false);
		});

		it('going back to the request in flight drops the one scheduled since', async () => {
			vi.useFakeTimers();
			request.mockResolvedValueOnce(graph);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(0);
			let resolve: (g: BrainGraph) => void = () => {};
			request.mockReturnValueOnce(
				new Promise<BrainGraph>((r) => {
					resolve = r;
				})
			);
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(400);
			vm.sync({ ...all, similar: true });
			await vi.advanceTimersByTimeAsync(100);
			vm.sync({ ...focused });
			await vi.advanceTimersByTimeAsync(1000);
			expect(request).toHaveBeenCalledTimes(2);
			resolve(other);
			await vi.advanceTimersByTimeAsync(0);
			expect(vm.loaded).toEqual(focused);
			expect(vm.stale).toBe(false);
		});
	});

	describe('stale', () => {
		async function shown() {
			vi.useFakeTimers();
			request.mockResolvedValueOnce(graph);
			const vm = new BrainGraphViewModel();
			vm.sync(all);
			await vi.advanceTimersByTimeAsync(0);
			return vm;
		}

		it('is false while nothing differs, while debouncing and while refreshing', async () => {
			const vm = await shown();
			expect(vm.stale).toBe(false);
			let release!: (g: BrainGraph) => void;
			request.mockReturnValueOnce(
				new Promise<BrainGraph>((r) => {
					release = r;
				})
			);
			vm.sync(focused);
			expect(vm.stale).toBe(false);
			await vi.advanceTimersByTimeAsync(400);
			expect(vm.refreshing).toBe(true);
			expect(vm.stale).toBe(false);
			release(other);
			await vi.advanceTimersByTimeAsync(0);
			expect(vm.stale).toBe(false);
		});

		it('is true after a refused refetch, and retry clears it', async () => {
			const vm = await shown();
			request.mockRejectedValueOnce(APIError.rateLimited(null));
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(400);
			expect(vm.rateLimited).toBe(true);
			expect(vm.stale).toBe(true);
			request.mockResolvedValueOnce(other);
			await vm.retry();
			expect(request).toHaveBeenLastCalledWith(
				expect.stringContaining('focus=ABC'),
				expect.anything()
			);
			expect(vm.stale).toBe(false);
			expect(vm.rateLimited).toBe(false);
			expect(vm.loaded).toEqual(focused);
		});

		it('is true after a failed refetch', async () => {
			const vm = await shown();
			request.mockRejectedValueOnce(httpError(500));
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(400);
			expect(vm.state.status).toBe('loaded');
			expect(vm.stale).toBe(true);
		});

		it('clears when the request goes back to the graph on screen', async () => {
			const vm = await shown();
			request.mockRejectedValueOnce(httpError(500));
			vm.sync(focused);
			await vi.advanceTimersByTimeAsync(400);
			expect(vm.stale).toBe(true);
			vm.sync(all);
			expect(vm.stale).toBe(false);
			await vi.advanceTimersByTimeAsync(1000);
			expect(request).toHaveBeenCalledTimes(2);
		});

		it('retry loads the last request after a failed first load', async () => {
			request.mockRejectedValueOnce(httpError(500));
			const vm = new BrainGraphViewModel();
			vm.sync(focused);
			await Promise.resolve();
			await Promise.resolve();
			expect(vm.state.status).toBe('failed');
			request.mockResolvedValueOnce(graph);
			await vm.retry();
			expect(vm.state.status).toBe('loaded');
			expect(vm.loaded).toEqual(focused);
		});
	});

	describe('knownVaults', () => {
		const personal = { id: 'V1', name: 'Personal', personal: true };
		const acme = { id: 'V2', name: 'Acme', personal: false };
		const zeta = { id: 'V0', name: 'Acme', personal: false };
		const withVaults = (vaults: BrainGraph['vaults']): BrainGraph => ({ ...graph, vaults });

		it('is every vault of the first unfiltered response, sorted by name then id', async () => {
			const vm = new BrainGraphViewModel();
			expect(vm.knownVaults).toEqual([]);
			request.mockResolvedValueOnce(withVaults([personal, acme, zeta]));
			await vm.load(all);
			expect(vm.knownVaults).toEqual([zeta, acme, personal]);
			// A narrowed response later does not shrink it.
			request.mockResolvedValueOnce(withVaults([personal]));
			await vm.load({ ...all, vaults: ['V1'] });
			expect(vm.knownVaults).toEqual([zeta, acme, personal]);
		});

		it('is the union of vaults seen until an unfiltered response arrives', async () => {
			const vm = new BrainGraphViewModel();
			request.mockResolvedValueOnce(withVaults([personal]));
			await vm.load({ ...all, vaults: ['V1'] });
			expect(vm.knownVaults).toEqual([personal]);
			request.mockResolvedValueOnce(withVaults([acme]));
			await vm.load({ ...all, vaults: ['V2'] });
			expect(vm.knownVaults).toEqual([acme, personal]);
			request.mockResolvedValueOnce(withVaults([personal, zeta]));
			await vm.load(all);
			expect(vm.knownVaults).toEqual([zeta, personal]);
		});
	});
});
