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
			'/v1/brain/graph?links=link%2Csource%2Ctag%2Cauthor%2Centity%2Cspace&limit=800'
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
		request.mockReturnValueOnce(new Promise<BrainGraph>((r) => (release = r)));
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
		request.mockReturnValueOnce(new Promise<BrainGraph>((r) => (releaseFirst = r)));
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
});
