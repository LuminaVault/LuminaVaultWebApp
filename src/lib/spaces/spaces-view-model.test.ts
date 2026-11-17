import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request } }
}));

const { SpacesViewModel } = await import('#lib/spaces/spaces-view-model.svelte.js');

const sampleSpace = {
	id: '00000000-0000-4000-8000-000000000001',
	name: 'Notes',
	slug: 'notes',
	icon: 'folder',
	noteCount: 3,
	category: 'work'
};

describe('SpacesViewModel.delete', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('rolls back optimistic removal when DELETE fails', async () => {
		const vm = new SpacesViewModel();
		vm.spaces = [sampleSpace];

		request.mockRejectedValueOnce(new Error('server error'));

		await expect(vm.delete(sampleSpace.id)).rejects.toThrow('server error');
		expect(vm.spaces).toEqual([sampleSpace]);
		expect(vm.error).toBeTruthy();
	});

	it('removes space from list when DELETE succeeds', async () => {
		const vm = new SpacesViewModel();
		vm.spaces = [sampleSpace];

		request.mockResolvedValueOnce({});

		await vm.delete(sampleSpace.id);
		expect(vm.spaces).toEqual([]);
	});
});
