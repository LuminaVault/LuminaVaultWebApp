import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import type { BrainNode } from './brain-api';

const request = vi.fn<(path: string, options: RequestOptions) => Promise<unknown>>();

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request } }
}));

const { NodeDetail } = await import('./node-detail.svelte');

const memory: BrainNode = {
	id: 'AAAAAAAA-0000-4000-8000-000000000004',
	kind: 'memory',
	label: 'Migration retro',
	weight: 1
};
const note: BrainNode = { ...memory, id: 'AAAAAAAA-0000-4000-8000-000000000001', kind: 'note' };

describe('NodeDetail', () => {
	beforeEach(() => request.mockReset());

	it('loads a memory by its id as given', async () => {
		request.mockResolvedValue({ id: memory.id, content: 'Body', reviewState: 'approved' });
		const detail = new NodeDetail();
		await detail.show(memory);
		expect(detail.open).toBe(true);
		expect(request).toHaveBeenCalledWith(`/v1/memory/${memory.id}`, expect.anything());
		expect(detail.memory).toEqual({
			status: 'loaded',
			value: { id: memory.id, content: 'Body', reviewState: 'approved' }
		});
	});

	it('opens a note without asking the server', async () => {
		const detail = new NodeDetail();
		await detail.show(note);
		expect(detail.open).toBe(true);
		expect(detail.node).toEqual(note);
		expect(detail.memory).toBeNull();
		expect(request).not.toHaveBeenCalled();
	});

	it('drops a memory that lands after another point was opened', async () => {
		let late!: (v: unknown) => void;
		request.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					late = resolve;
				})
		);
		const detail = new NodeDetail();
		const first = detail.show(memory);
		await detail.show(note);
		late({ id: memory.id, content: 'Late', reviewState: 'approved' });
		await first;
		expect(detail.node).toEqual(note);
		expect(detail.memory).toBeNull();
	});
});

describe('NodeDetail vault', () => {
	beforeEach(() => request.mockReset());

	it('asks for a memory in the vault it lives in', async () => {
		request.mockResolvedValue({ id: memory.id, content: 'Body', reviewState: 'approved' });
		const detail = new NodeDetail();
		await detail.show({ ...memory, vaultID: 'VAULT-B' });
		expect(request).toHaveBeenCalledWith(
			`/v1/memory/${memory.id}`,
			expect.objectContaining({ headers: { 'X-Vault-ID': 'VAULT-B' } })
		);
	});

	it('leaves the vault to the client when the point has none', async () => {
		request.mockResolvedValue({ id: memory.id, content: 'Body', reviewState: 'approved' });
		const detail = new NodeDetail();
		await detail.show(memory);
		expect(request.mock.calls[0][1].headers).toBeUndefined();
	});
});
