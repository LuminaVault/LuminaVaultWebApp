import { describe, expect, it, vi } from 'vitest';

vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
	describeSchedule,
	optimisticReview,
	REVIEW_ACTIONS,
	REVIEW_FAILED,
	reviewToast,
	withoutItem,
	type ResurfaceItem
} from './resurface';
import { createResurfaceQueue } from './resurface-queue.svelte';

function item(memoryId: string): ResurfaceItem {
	return {
		memoryId,
		snippet: `Snippet ${memoryId}`,
		createdAt: '2025-10-16T09:00:00Z',
		reason: 'onThisDay',
		why: 'Saved a year ago today'
	};
}

function notifier() {
	return { success: vi.fn(), error: vi.fn() };
}

describe('reviewToast', () => {
	it('says what each answer schedules', () => {
		expect(reviewToast('kept')).toBe('Kept');
		expect(reviewToast('soon')).toBe('See it again in 3 days');
		expect(reviewToast('later')).toBe('See it again in about a month');
		expect(reviewToast('never')).toBe("Won't show this again");
	});

	it('lists the four buttons in one order everywhere', () => {
		expect(REVIEW_ACTIONS.map((entry) => entry.label)).toEqual(['Keep', 'Soon', 'Later', 'Never']);
	});
});

describe('optimisticReview', () => {
	it('applies first, then posts the action and confirms', async () => {
		const order: string[] = [];
		const request = vi.fn(async () => {
			order.push('request');
			return { memoryId: 'm1', reviewedAt: 'now', reviewCount: 1, nextReviewAt: 'later' };
		});
		const notify = notifier();

		const response = await optimisticReview({
			api: { request } as never,
			memoryId: 'm1',
			action: 'soon',
			apply: () => order.push('apply'),
			rollback: () => order.push('rollback'),
			notify
		});

		expect(order).toEqual(['apply', 'request']);
		expect(request).toHaveBeenCalledWith('/v1/memory/m1/review', {
			method: 'POST',
			body: { action: 'soon' }
		});
		expect(notify.success).toHaveBeenCalledWith('See it again in 3 days');
		expect(notify.error).not.toHaveBeenCalled();
		expect(response?.reviewCount).toBe(1);
	});

	it('rolls back and reports when the server refuses', async () => {
		const order: string[] = [];
		const notify = notifier();

		const response = await optimisticReview({
			api: { request: vi.fn().mockRejectedValue(new Error('Server said no')) } as never,
			memoryId: 'm1',
			action: 'never',
			apply: () => order.push('apply'),
			rollback: () => order.push('rollback'),
			notify
		});

		expect(response).toBeNull();
		expect(order).toEqual(['apply', 'rollback']);
		expect(notify.success).not.toHaveBeenCalled();
		expect(notify.error).toHaveBeenCalledWith(REVIEW_FAILED, 'Server said no');
	});
});

describe('withoutItem', () => {
	it('puts an item back where it was, once', () => {
		const items = [item('a'), item('b'), item('c')];
		const { next, restore } = withoutItem(items, 'b');
		expect(next.map((i) => i.memoryId)).toEqual(['a', 'c']);
		const restored = restore(next);
		expect(restored.map((i) => i.memoryId)).toEqual(['a', 'b', 'c']);
		expect(restore(restored).map((i) => i.memoryId)).toEqual(['a', 'b', 'c']);
	});

	it('clamps the old index when the list has shrunk since', () => {
		const { restore } = withoutItem([item('a'), item('b'), item('c')], 'c');
		expect(restore([item('a')]).map((i) => i.memoryId)).toEqual(['a', 'c']);
	});
});

describe('describeSchedule', () => {
	it('names the day it comes back, or that it will not', () => {
		expect(describeSchedule({ resurfaceMuted: true })).toBe("Won't show this again");
		expect(describeSchedule({ nextReviewAt: '2026-10-19T12:00:00Z' }, 'en-US')).toBe(
			'Comes back Oct 19'
		);
		expect(describeSchedule({})).toBe('Kept');
	});
});

describe('ResurfaceQueue', () => {
	function serve(items: ResurfaceItem[], review: () => Promise<unknown>) {
		return vi.fn(async (path: string) => {
			if (path.startsWith('/v1/me/resurface')) return { items };
			return review();
		});
	}

	it('asks for its limit and shows the first item', async () => {
		const request = serve([item('a'), item('b')], async () => ({}));
		const queue = createResurfaceQueue({ api: { request } as never, limit: 3, notify: notifier() });

		await queue.load();

		expect(request).toHaveBeenCalledWith('/v1/me/resurface?limit=3');
		expect(queue.status).toBe('loaded');
		expect(queue.current?.memoryId).toBe('a');
	});

	it('moves to the next item at the click, before the server answers', async () => {
		let answer: (value: unknown) => void = () => {};
		const request = serve(
			[item('a'), item('b')],
			() =>
				new Promise((resolve) => {
					answer = resolve;
				})
		);
		const notify = notifier();
		const queue = createResurfaceQueue({ api: { request } as never, limit: 3, notify });
		await queue.load();

		const pending = queue.review('a', 'later');
		expect(queue.current?.memoryId).toBe('b');

		answer({ memoryId: 'a', reviewedAt: 'now', reviewCount: 1 });
		expect(await pending).toBe(true);
		expect(queue.items.map((i) => i.memoryId)).toEqual(['b']);
		expect(notify.success).toHaveBeenCalledWith('See it again in about a month');
	});

	it('brings the item back to the front when the review fails', async () => {
		const request = serve([item('a'), item('b')], async () => {
			throw new Error('offline');
		});
		const notify = notifier();
		const queue = createResurfaceQueue({ api: { request } as never, limit: 3, notify });
		await queue.load();

		expect(await queue.review('a', 'kept')).toBe(false);

		expect(queue.items.map((i) => i.memoryId)).toEqual(['a', 'b']);
		expect(notify.error).toHaveBeenCalledWith(REVIEW_FAILED, 'offline');
	});

	it('is empty once every item is answered', async () => {
		const request = serve([item('a')], async () => ({}));
		const queue = createResurfaceQueue({ api: { request } as never, limit: 3, notify: notifier() });
		await queue.load();

		await queue.review('a', 'never');

		expect(queue.current).toBeNull();
	});

	it('marks a failed load, which Home renders as nothing', async () => {
		const request = vi.fn().mockRejectedValue(new Error('down'));
		const queue = createResurfaceQueue({ api: { request } as never, limit: 10 });

		await queue.load();

		expect(queue.status).toBe('failed');
		expect(queue.items).toEqual([]);
	});
});
