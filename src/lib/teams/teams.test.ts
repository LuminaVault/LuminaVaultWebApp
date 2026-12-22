import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
	userId: 'ada' as string | null,
	activeVaultId: 'personal' as string | null,
	setActiveVault: vi.fn(),
	api: { request: (_path: string): Promise<unknown> => Promise.resolve([]) }
}));
vi.mock('#lib/stores/session.svelte.js', () => ({ session }));

import { navFeatureOn } from '#lib/community/community.svelte.js';
import { teamsStore } from './teams.svelte.js';

const personal = { id: 'personal', name: 'Personal', isPersonal: true };
const shared = { id: 'shared', name: 'Launch', isPersonal: false };
const team = { id: 'team-1', name: 'Crew' };

function answer(teams: unknown[], vaults: unknown[]) {
	session.api.request = (path) => Promise.resolve(path === '/v1/teams' ? teams : vaults);
}

describe('teamsStore', () => {
	beforeEach(async () => {
		session.userId = 'ada';
		answer([], [personal]);
		await teamsStore.load();
	});

	it('is not in a team with only a personal vault', () => {
		expect(teamsStore.inTeam).toBe(false);
		expect(navFeatureOn('teams')).toBe(false);
	});

	it('is in a team through a membership, or through a shared vault alone', async () => {
		answer([team], [personal]);
		await teamsStore.load();
		expect(navFeatureOn('teams')).toBe(true);
		answer([], [personal, shared]);
		await teamsStore.load();
		expect(navFeatureOn('teams')).toBe(true);
	});

	it('keeps the list when a reload fails for the same person', async () => {
		answer([team], [personal, shared]);
		await teamsStore.load();
		session.api.request = () => Promise.reject(new Error('offline'));
		await teamsStore.load();
		expect(teamsStore.inTeam).toBe(true);
	});

	it('forgets the last person at once when someone else signs in', async () => {
		answer([team], [personal, shared]);
		await teamsStore.load();
		session.userId = 'grace';
		session.api.request = () => Promise.reject(new Error('offline'));
		const loading = teamsStore.load();
		expect(teamsStore.inTeam).toBe(false);
		await loading;
		expect(teamsStore.vaults).toEqual([]);
	});

	it('drops an answer that lands after someone else signed in', async () => {
		let land: (value: unknown) => void = () => {};
		session.api.request = (path) =>
			path === '/v1/teams'
				? new Promise((resolve) => {
						land = resolve;
					})
				: Promise.resolve([personal, shared]);
		const late = teamsStore.load();
		session.userId = 'grace';
		answer([], [personal]);
		await teamsStore.load();
		land([team]);
		await late;
		expect(teamsStore.inTeam).toBe(false);
	});
});
