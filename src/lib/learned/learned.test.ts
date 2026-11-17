import { describe, expect, it, vi } from 'vitest';

vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
	decideMemory,
	decideSoulChange,
	decisionToast,
	formatLearnedRange,
	kindLabel,
	LEARNED_FAILED,
	learnedCount,
	optimisticDecision,
	withoutId,
	type LearnedDigest
} from './learned';
import { createLearnedDigest } from './learned-digest.svelte';

const digest: LearnedDigest = {
	since: '2026-10-13T18:00:00Z',
	until: '2026-10-20T18:00:00Z',
	soulChanges: [
		{
			id: 'chg-1',
			title: 'You prefer short answers',
			summary: 'Lead with the answer, then the detail.',
			createdAt: '2026-10-18T09:00:00Z'
		}
	],
	memories: [
		{
			id: 'mem-1',
			snippet: 'Use advisory locks for the importer.',
			kind: 'decision',
			reviewState: 'pending',
			createdAt: '2026-10-17T09:00:00Z'
		},
		{
			id: 'mem-2',
			snippet: 'Weekly reviews over monthly ones.',
			kind: 'preference',
			reviewState: 'auto',
			createdAt: '2026-10-16T09:00:00Z'
		}
	]
};

function notifier() {
	return { success: vi.fn(), error: vi.fn() };
}

function stubApi(answer: (path: string, init?: unknown) => Promise<unknown>) {
	const request = vi.fn(answer);
	return { api: { request } as never, request };
}

describe('learned helpers', () => {
	it('counts both groups', () => {
		expect(learnedCount(digest)).toBe(3);
		expect(learnedCount({ soulChanges: [], memories: [] })).toBe(0);
		expect(learnedCount(null)).toBe(0);
	});

	it('formats the window as calendar dates', () => {
		expect(formatLearnedRange(digest.since, digest.until, 'en-US')).toBe('Oct 13 – Oct 20');
		expect(formatLearnedRange('nope', digest.until, 'en-US')).toBe('');
	});

	it('labels kinds and decisions', () => {
		expect(kindLabel('preference')).toBe('Preference');
		expect(kindLabel('decision')).toBe('Decision');
		expect(kindLabel('')).toBe('Memory');
		expect(decisionToast('keep')).toBe('Kept');
		expect(decisionToast('forget')).toBe('Forgotten');
	});
});

describe('learned requests', () => {
	it('approves or rejects a SOUL change through the self-improvement endpoints', async () => {
		const { api, request } = stubApi(async () => ({}));
		await decideSoulChange(api, 'chg-1', 'keep');
		await decideSoulChange(api, 'chg-1', 'forget');
		expect(request).toHaveBeenNthCalledWith(1, '/v1/me/improvement/changes/chg-1/approve', {
			method: 'POST'
		});
		expect(request).toHaveBeenNthCalledWith(2, '/v1/me/improvement/changes/chg-1/reject', {
			method: 'POST'
		});
	});

	it('patches the memory review state, as the memories page does', async () => {
		const { api, request } = stubApi(async () => ({}));
		await decideMemory(api, 'mem-1', 'keep');
		await decideMemory(api, 'mem-1', 'forget');
		expect(request).toHaveBeenNthCalledWith(1, '/v1/memory/mem-1', {
			method: 'PATCH',
			body: { reviewState: 'approved' }
		});
		expect(request).toHaveBeenNthCalledWith(2, '/v1/memory/mem-1', {
			method: 'PATCH',
			body: { reviewState: 'rejected' }
		});
	});
});

describe('optimisticDecision', () => {
	it('applies first, then sends and confirms', async () => {
		const order: string[] = [];
		const notify = notifier();
		const ok = await optimisticDecision({
			decision: 'keep',
			apply: () => order.push('apply'),
			rollback: () => order.push('rollback'),
			send: async () => void order.push('send'),
			notify
		});
		expect(ok).toBe(true);
		expect(order).toEqual(['apply', 'send']);
		expect(notify.success).toHaveBeenCalledWith('Kept');
		expect(notify.error).not.toHaveBeenCalled();
	});

	it('rolls back and reports when the server refuses', async () => {
		const order: string[] = [];
		const notify = notifier();
		const ok = await optimisticDecision({
			decision: 'forget',
			apply: () => order.push('apply'),
			rollback: () => order.push('rollback'),
			send: () => Promise.reject(new Error('Server said no')),
			notify
		});
		expect(ok).toBe(false);
		expect(order).toEqual(['apply', 'rollback']);
		expect(notify.error).toHaveBeenCalledWith(LEARNED_FAILED, 'Server said no');
		expect(notify.success).not.toHaveBeenCalled();
	});
});

describe('withoutId', () => {
	it('removes the item and puts it back in its old place', () => {
		const { next, restore } = withoutId(digest.memories, 'mem-1');
		expect(next.map((m) => m.id)).toEqual(['mem-2']);
		expect(restore(next).map((m) => m.id)).toEqual(['mem-1', 'mem-2']);
	});

	it('is idempotent and clamps when others left meanwhile', () => {
		const { restore } = withoutId(digest.memories, 'mem-2');
		expect(restore([]).map((m) => m.id)).toEqual(['mem-2']);
		expect(restore(digest.memories).map((m) => m.id)).toEqual(['mem-1', 'mem-2']);
	});
});

describe('LearnedDigestState', () => {
	it('loads both groups from the digest', async () => {
		const { api, request } = stubApi(async () => digest);
		const state = createLearnedDigest({ api, notify: notifier() });
		await state.load();
		expect(request).toHaveBeenCalledWith('/v1/me/learned');
		expect(state.status).toBe('loaded');
		expect(state.count).toBe(3);
		expect(state.since).toBe(digest.since);
	});

	it('marks a first failed load as failed', async () => {
		const { api } = stubApi(() => Promise.reject(new Error('down')));
		const state = createLearnedDigest({ api, notify: notifier() });
		await state.load();
		expect(state.status).toBe('failed');
	});

	it('removes a kept memory at once and keeps it gone on success', async () => {
		let resolvePatch!: () => void;
		const { api, request } = stubApi(async (path) => {
			if (path === '/v1/me/learned') return digest;
			return new Promise<void>((resolve) => {
				resolvePatch = resolve;
			});
		});
		const notify = notifier();
		const state = createLearnedDigest({ api, notify });
		await state.load();

		const pending = state.decideMemory('mem-1', 'keep');
		expect(state.memories.map((m) => m.id)).toEqual(['mem-2']);
		resolvePatch();
		expect(await pending).toBe(true);
		expect(state.memories.map((m) => m.id)).toEqual(['mem-2']);
		expect(request).toHaveBeenLastCalledWith('/v1/memory/mem-1', {
			method: 'PATCH',
			body: { reviewState: 'approved' }
		});
		expect(notify.success).toHaveBeenCalledWith('Kept');
	});

	it('puts a SOUL change back when the server refuses', async () => {
		const { api } = stubApi(async (path) => {
			if (path === '/v1/me/learned') return digest;
			throw new Error('SOUL.md changed since review');
		});
		const notify = notifier();
		const state = createLearnedDigest({ api, notify });
		await state.load();

		expect(await state.decideSoulChange('chg-1', 'keep')).toBe(false);
		expect(state.soulChanges.map((c) => c.id)).toEqual(['chg-1']);
		expect(notify.error).toHaveBeenCalledWith(LEARNED_FAILED, 'SOUL.md changed since review');
	});

	it('ignores an id it does not have', async () => {
		const { api, request } = stubApi(async () => digest);
		const state = createLearnedDigest({ api, notify: notifier() });
		await state.load();
		expect(await state.decideMemory('nope', 'forget')).toBe(false);
		expect(request).toHaveBeenCalledTimes(1);
	});
});
