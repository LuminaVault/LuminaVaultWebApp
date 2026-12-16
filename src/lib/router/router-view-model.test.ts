import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request } }
}));

const { RouterViewModel } = await import('#lib/router/router-view-model.svelte.js');

const responses: Record<string, unknown> = {
	'/v1/router': { profiles: [{ id: 'p1', name: 'Default' }], defaultProfileID: 'p1' },
	'/v1/router/catalog': { models: [], taskTypes: [], surfaces: [] },
	'/v1/router/dashboard': { requests: 3 },
	'/v1/router/bindings': { bindings: [] },
	'/v1/me/preferences/llm': { mode: 'managed', primaryProvider: 'openRouter' }
};

function failing(failed: string) {
	request.mockImplementation(async (path: string) => {
		if (path === failed) throw new Error(`${path} unavailable`);
		if (path in responses) return responses[path];
		throw new Error(`unexpected path ${path}`);
	});
}

describe('RouterViewModel.load', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('keeps the profiles when only the dashboard fails', async () => {
		failing('/v1/router/dashboard');

		const vm = new RouterViewModel();
		await vm.load();

		expect(vm.error).toBeNull();
		expect(vm.selected?.id).toBe('p1');
		expect(vm.dashboard).toBeNull();
		expect(vm.loading).toBe(false);
	});

	it('reports an error when the profiles fail', async () => {
		failing('/v1/router');

		const vm = new RouterViewModel();
		await vm.load();

		expect(vm.error).not.toBeNull();
		expect(vm.profiles).toEqual([]);
		expect(vm.loading).toBe(false);
	});
});
