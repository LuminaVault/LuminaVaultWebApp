/**
 * The Chat badge store. What matters: it fetches a thread only when its inbox
 * row moved, opening a thread clears it for good, and a broken or missing
 * `localStorage` degrades to "never seen" instead of throwing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chatUnread, type UnreadStorage } from './status.svelte';

class MemoryStorage implements UnreadStorage {
	map = new Map<string, string>();
	getItem(key: string) {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.map.set(key, value);
	}
}

const hermie = (lastMessageAt: string) => ({ id: 'h1', title: 'Hermie', lastMessageAt });
const other = { id: 'c2', title: 'Migration planning', lastMessageAt: '2026-09-24T09:00:00Z' };
const brief = (createdAt: string) => ({ role: 'assistant', origin: 'proactive', createdAt });

let storage: MemoryStorage;

beforeEach(() => {
	storage = new MemoryStorage();
	chatUnread.useStorage(storage);
	chatUnread.clear();
});

describe('chatUnread', () => {
	it('counts proactive messages in the Hermie thread and nowhere else', async () => {
		const load = vi.fn(async () => [brief('2026-09-24T06:00:00Z')]);
		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z'), other], load);

		expect(chatUnread.countFor('h1')).toBe(1);
		expect(chatUnread.countFor('c2')).toBe(0);
		expect(chatUnread.total).toBe(1);
		expect(load).toHaveBeenCalledTimes(1);
		expect(load).toHaveBeenCalledWith('h1');
	});

	it('does not refetch a thread whose row has not moved', async () => {
		const load = vi.fn(async () => [brief('2026-09-24T06:00:00Z')]);
		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z')], load);
		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z')], load);
		expect(load).toHaveBeenCalledTimes(1);
		expect(chatUnread.total).toBe(1);

		await chatUnread.refresh([hermie('2026-09-24T07:00:00Z')], async () => [
			brief('2026-09-24T06:00:00Z'),
			brief('2026-09-24T07:00:00Z')
		]);
		expect(chatUnread.total).toBe(2);
	});

	it('clears on opening the thread and stays clear on the next poll', async () => {
		const load = vi.fn(async () => [brief('2026-09-24T06:00:00Z')]);
		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z')], load);
		expect(chatUnread.total).toBe(1);

		chatUnread.view('h1');
		chatUnread.markSeen('h1', '2026-09-24T06:00:00Z', { proactive: true });
		chatUnread.view(null);
		expect(chatUnread.total).toBe(0);

		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z')], load);
		expect(chatUnread.total).toBe(0);
		expect(load).toHaveBeenCalledTimes(1);
	});

	it('keeps the badge clear for the thread on screen', async () => {
		chatUnread.view('h1');
		const load = vi.fn(async () => [brief('2026-09-24T08:00:00Z')]);
		await chatUnread.refresh([hermie('2026-09-24T08:00:00Z')], load);
		expect(chatUnread.total).toBe(0);
		expect(load).not.toHaveBeenCalled();
		expect(chatUnread.seenAt('h1')).toBe('2026-09-24T08:00:00Z');
	});

	it('never moves the watermark backwards', () => {
		chatUnread.markSeen('h1', '2026-09-24T08:00:00Z');
		chatUnread.markSeen('h1', '2026-09-23T08:00:00Z');
		expect(chatUnread.seenAt('h1')).toBe('2026-09-24T08:00:00Z');
	});

	it('follows a renamed thread it has seen proactive messages in', async () => {
		chatUnread.markSeen('h1', '2026-09-23T06:00:00Z', { proactive: true });
		await chatUnread.refresh(
			[{ id: 'h1', title: 'Morning notes', lastMessageAt: '2026-09-24T06:00:00Z' }],
			async () => [brief('2026-09-24T06:00:00Z')]
		);
		expect(chatUnread.countFor('h1')).toBe(1);
	});

	it('keeps the previous count when a thread fetch fails', async () => {
		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z')], async () => [
			brief('2026-09-24T06:00:00Z')
		]);
		await chatUnread.refresh([hermie('2026-09-24T07:00:00Z')], async () => {
			throw new Error('offline');
		});
		expect(chatUnread.total).toBe(1);
	});

	it('drops a count when its thread leaves the inbox', async () => {
		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z')], async () => [
			brief('2026-09-24T06:00:00Z')
		]);
		await chatUnread.refresh([other], async () => []);
		expect(chatUnread.total).toBe(0);
	});

	it('works with no storage at all, and with storage that throws', async () => {
		chatUnread.useStorage(null);
		await chatUnread.refresh([hermie('2026-09-24T06:00:00Z')], async () => [
			brief('2026-09-24T06:00:00Z')
		]);
		expect(chatUnread.total).toBe(1);
		expect(() => chatUnread.markSeen('h1', '2026-09-24T06:00:00Z')).not.toThrow();

		chatUnread.clear();
		chatUnread.useStorage({
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {
				throw new Error('QuotaExceeded');
			}
		});
		expect(chatUnread.seenAt('h1')).toBeNull();
		expect(() => chatUnread.markSeen('h1', '2026-09-24T06:00:00Z')).not.toThrow();
		expect(chatUnread.total).toBe(0);
	});
});
