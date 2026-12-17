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
	'/v1/me/providers': { providers: [] }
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

describe('RouterViewModel routing policy where Auto cannot be saved', () => {
	const byokProfile = {
		id: 'p1',
		name: 'Default',
		mode: 'byok',
		objective: { quality: 40, cost: 30, latency: 30 },
		budget: {},
		allowedProviders: [],
		blockedProviders: [],
		defaultAction: { kind: 'sequential', routes: [] },
		rules: [],
		routingPolicy: 'autoSmart',
		revision: 4
	};

	/** `null` makes the providers call fail. */
	function serve(providers: Array<{ provider: string; hasCredential: boolean }> | null) {
		request.mockImplementation(async (path: string, init?: { method?: string }) => {
			if (path === '/v1/router') return { profiles: [byokProfile], defaultProfileID: 'p1' };
			if (path === '/v1/me/providers') {
				if (providers === null) throw new Error('providers unavailable');
				return { providers };
			}
			if (path === '/v1/router/p1' && init?.method === 'PUT')
				return { ...byokProfile, revision: 5 };
			if (path in responses) return responses[path];
			throw new Error(`unexpected path ${path}`);
		});
	}

	beforeEach(() => {
		request.mockReset();
	});

	it('shows Balanced for BYOK without an OpenRouter credential, and saves it', async () => {
		serve([
			{ provider: 'anthropic', hasCredential: true },
			{ provider: 'openRouter', hasCredential: false }
		]);

		const vm = new RouterViewModel();
		await vm.load();

		expect(vm.selected?.routingPolicy).toBe('balanced');
		expect(vm.selected?.objective).toEqual({ quality: 50, cost: 25, latency: 25 });
		expect(vm.isAutoRoutingAvailable).toBe(false);
		expect(vm.dirty).toBe(false);

		vm.updateBudget('soft', 5);
		await vm.save();

		const bodies = request.mock.calls
			.filter((c) => c[0] === '/v1/router/p1')
			.map((c) => (c[1] as { body: unknown }).body);
		expect(bodies).toMatchObject([{ routingPolicy: 'balanced' }]);
	});

	it('keeps Auto when an OpenRouter credential is stored, whatever the primary provider', async () => {
		serve([
			{ provider: 'anthropic', hasCredential: true },
			{ provider: 'openRouter', hasCredential: true }
		]);

		const vm = new RouterViewModel();
		await vm.load();

		expect(vm.selected?.routingPolicy).toBe('autoSmart');
		expect(vm.isAutoRoutingAvailable).toBe(true);
	});

	it('keeps the stored policy when the providers call fails', async () => {
		serve(null);

		const vm = new RouterViewModel();
		await vm.load();

		expect(vm.selected?.routingPolicy).toBe('autoSmart');
	});

	it('keeps Auto on a managed profile without any credential', async () => {
		serve([]);
		request.mockImplementationOnce(async () => ({
			profiles: [{ ...byokProfile, mode: 'managed' }],
			defaultProfileID: 'p1'
		}));

		const vm = new RouterViewModel();
		await vm.load();

		expect(vm.selected?.routingPolicy).toBe('autoSmart');
		expect(vm.isAutoRoutingAvailable).toBe(true);
	});
});
