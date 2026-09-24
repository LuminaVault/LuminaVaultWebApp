import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request } }
}));

vi.mock('#lib/dashboard/health.js', () => ({
	isApiOnline: vi.fn(async () => true)
}));

const { HomeViewModel } = await import('#lib/dashboard/home-view-model.svelte.js');

describe('HomeViewModel.refresh', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('loads each card independently — one failure does not block others', async () => {
		request.mockImplementation(async (path: string) => {
			if (path === '/v1/dashboard/stats') {
				throw new Error('stats unavailable');
			}
			if (path === '/v1/dashboard/profile') {
				return { powerLevel: 3, badgeCount: 2, streakDays: 5 };
			}
			if (path.startsWith('/v1/dashboard/home')) {
				return { skills: [], jobs: [], reminders: [] };
			}
			if (path.startsWith('/v1/tasks')) return { tasks: [] };
			if (path.startsWith('/v1/insights')) return { insights: [] };
			if (path === '/v1/analytics/usage-summary') {
				return { monthToDateTokens: 100, monthToDateCostUsd: 0.5 };
			}
			throw new Error(`unexpected path ${path}`);
		});

		const vm = new HomeViewModel();
		await vm.refresh();

		expect(vm.stats.status).toBe('failed');
		expect(vm.profile.status).toBe('loaded');
		expect(vm.home.status).toBe('loaded');
		expect(vm.tasks.status).toBe('loaded');
		expect(vm.insights.status).toBe('loaded');
		expect(vm.usage.status).toBe('loaded');
		expect(vm.isRefreshing).toBe(false);
	});

	it('sets all cards to loading then resolves on refresh', async () => {
		request.mockImplementation(async (path: string) => {
			if (path === '/v1/dashboard/stats') return { memoriesToday: 1, memoriesTotal: 10 };
			if (path === '/v1/dashboard/profile') return { powerLevel: 1 };
			if (path.startsWith('/v1/dashboard/home')) return { skills: [] };
			if (path.startsWith('/v1/tasks')) return { tasks: [] };
			if (path.startsWith('/v1/insights')) return { insights: [] };
			if (path === '/v1/analytics/usage-summary') return { monthToDateTokens: 0 };
			return {};
		});

		const vm = new HomeViewModel();
		const refreshPromise = vm.refresh();

		expect(vm.stats.status).toBe('loading');
		expect(vm.isRefreshing).toBe(true);

		await refreshPromise;

		expect(vm.stats.status).toBe('loaded');
		expect(vm.isRefreshing).toBe(false);
	});

	it('leaves loaded cards on screen during a silent refresh', async () => {
		request.mockImplementation(async (path: string) => {
			if (path === '/v1/dashboard/stats') return { memoriesToday: 1, memoriesTotal: 10 };
			if (path === '/v1/dashboard/profile') return { powerLevel: 1 };
			if (path.startsWith('/v1/dashboard/home')) return { skills: [] };
			if (path.startsWith('/v1/tasks')) return { tasks: [] };
			if (path.startsWith('/v1/insights')) return { insights: [] };
			if (path === '/v1/analytics/usage-summary') return { monthToDateTokens: 0 };
			return {};
		});

		const vm = new HomeViewModel();
		await vm.refresh();

		const silent = vm.refresh({ silent: true });

		// A background poll must not blank the dashboard behind the reader.
		expect(vm.stats.status).toBe('loaded');
		expect(vm.isRefreshing).toBe(false);

		await silent;

		expect(vm.stats.status).toBe('loaded');
	});

	it('reloads home when the period changes', async () => {
		request.mockImplementation(async (path: string) => {
			if (path.startsWith('/v1/dashboard/home')) {
				return { period: new URL(path, 'https://lv.test').searchParams.get('period') };
			}
			return {};
		});

		const vm = new HomeViewModel();
		await vm.setPeriod('week');
		expect(vm.period).toBe('week');
		expect(request).toHaveBeenCalledWith('/v1/dashboard/home?period=week');
	});
});
