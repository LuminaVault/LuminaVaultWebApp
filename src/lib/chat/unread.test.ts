/**
 * What the Chat badge counts. The two ways to get this wrong are both about
 * trust: announcing briefings the user already answered, and missing one
 * because a watermark or a timestamp was malformed.
 */
import { describe, expect, it } from 'vitest';
import {
	changedSince,
	isProactiveThread,
	laterOf,
	latestMessageAt,
	unreadBadgeText,
	unreadLabel,
	unreadProactiveCount
} from './unread';

const brief = (createdAt: string) => ({ role: 'assistant', origin: 'proactive', createdAt });
const reply = (createdAt: string) => ({ role: 'assistant', origin: 'reply', createdAt });
const user = (createdAt: string) => ({ role: 'user', createdAt });

describe('unreadProactiveCount', () => {
	it('counts every proactive message when this browser never looked', () => {
		expect(
			unreadProactiveCount([brief('2026-09-23T06:00:00Z'), brief('2026-09-24T06:00:00Z')], null)
		).toBe(2);
	});

	it('counts only what is newer than the watermark', () => {
		const messages = [brief('2026-09-23T06:00:00Z'), brief('2026-09-24T06:00:00Z')];
		expect(unreadProactiveCount(messages, '2026-09-23T06:00:00Z')).toBe(1);
		expect(unreadProactiveCount(messages, '2026-09-24T07:00:00Z')).toBe(0);
	});

	it('ignores ordinary replies and user turns', () => {
		expect(unreadProactiveCount([reply('2026-09-24T06:00:00Z')], null)).toBe(0);
	});

	// Answered on the phone = read, even in a browser with no watermark.
	it('treats a later user turn as having read everything before it', () => {
		const messages = [
			brief('2026-09-23T06:00:00Z'),
			user('2026-09-23T08:00:00Z'),
			reply('2026-09-23T08:00:01Z'),
			brief('2026-09-24T06:00:00Z')
		];
		expect(unreadProactiveCount(messages, null)).toBe(1);
	});

	it('does not count a message it cannot place in time', () => {
		expect(unreadProactiveCount([{ role: 'assistant', origin: 'proactive' }], null)).toBe(0);
		expect(unreadProactiveCount([brief('not a date')], null)).toBe(0);
	});

	it('survives a garbage watermark by treating it as never seen', () => {
		expect(unreadProactiveCount([brief('2026-09-24T06:00:00Z')], 'garbage')).toBe(1);
	});
});

describe('changedSince', () => {
	it('says yes with no watermark, and when the row moved past it', () => {
		expect(changedSince('2026-09-24T06:00:00Z', null)).toBe(true);
		expect(changedSince('2026-09-24T06:00:00Z', '2026-09-23T06:00:00Z')).toBe(true);
	});

	it('says no for a row at or before the watermark', () => {
		expect(changedSince('2026-09-24T06:00:00Z', '2026-09-24T06:00:00Z')).toBe(false);
		expect(changedSince('2026-09-23T06:00:00Z', '2026-09-24T06:00:00Z')).toBe(false);
	});
});

describe('isProactiveThread', () => {
	it('recognises the server-titled thread and a remembered id', () => {
		expect(isProactiveThread({ id: 'a', title: 'Hermie' }, new Set())).toBe(true);
		expect(isProactiveThread({ id: 'a', title: 'Renamed' }, new Set(['a']))).toBe(true);
		expect(isProactiveThread({ id: 'b', title: 'Migration planning' }, new Set(['a']))).toBe(false);
	});
});

describe('timestamps', () => {
	it('laterOf picks the later valid value', () => {
		expect(laterOf('2026-09-23T06:00:00Z', '2026-09-24T06:00:00Z')).toBe('2026-09-24T06:00:00Z');
		expect(laterOf('2026-09-24T06:00:00Z', null)).toBe('2026-09-24T06:00:00Z');
		expect(laterOf('junk', '2026-09-24T06:00:00Z')).toBe('2026-09-24T06:00:00Z');
		expect(laterOf(null, undefined)).toBeNull();
	});

	it('latestMessageAt finds the newest message', () => {
		expect(
			latestMessageAt([brief('2026-09-24T06:00:00Z'), user('2026-09-23T06:00:00Z'), { role: 'x' }])
		).toBe('2026-09-24T06:00:00Z');
	});
});

describe('copy', () => {
	it('labels singular and plural for a screen reader', () => {
		expect(unreadLabel(1)).toBe('1 new message from Hermie');
		expect(unreadLabel(3)).toBe('3 new messages from Hermie');
	});

	it('caps the badge text', () => {
		expect(unreadBadgeText(4)).toBe('4');
		expect(unreadBadgeText(12)).toBe('9+');
	});
});
