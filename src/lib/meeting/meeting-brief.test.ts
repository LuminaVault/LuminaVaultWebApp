import { describe, expect, it, vi } from 'vitest';
import { APIError, isAPIError } from '#lib/api/errors.js';
import {
	attendeeLabel,
	attendeesSummary,
	EVENTS_LIMIT,
	fetchMeetingBrief,
	fetchUpcomingEvents,
	formatMeetingTime,
	hasMemories,
	isNotFound,
	MeetingBriefCache,
	meetingBriefEnabled,
	meetingBriefPath,
	nextMeeting,
	NEXT_MEETING_WINDOW_MS,
	type CalendarEvent,
	type MeetingBrief
} from './meeting-brief';
import { createMeetingBriefs } from './meeting-brief-state.svelte';

const NOW = new Date('2026-10-21T09:00:00Z');

function event(
	id: string,
	startsAt: string,
	overrides: Partial<CalendarEvent> = {}
): CalendarEvent {
	const start = new Date(startsAt);
	return {
		id,
		source: 'apple_eventkit',
		externalID: `ext-${id}`,
		title: `Meeting ${id}`,
		startsAt,
		endsAt: Number.isNaN(start.getTime())
			? startsAt
			: new Date(start.getTime() + 30 * 60_000).toISOString(),
		allDay: false,
		status: 'confirmed',
		...overrides
	};
}

function brief(id: string, memoryCount = 2): MeetingBrief {
	return {
		event: {
			id,
			title: `Meeting ${id}`,
			startsAt: '2026-10-21T10:00:00Z',
			endsAt: '2026-10-21T10:30:00Z',
			attendees: [{ name: 'Ana' }, { email: 'ben@example.com' }]
		},
		memories: Array.from({ length: memoryCount }, (_, index) => ({
			id: `mem-${index + 1}`,
			snippet: `Note ${index + 1}`,
			kind: 'note',
			createdAt: '2026-10-01T09:00:00Z',
			similarity: 0.8
		})),
		why: memoryCount > 0 ? `You mentioned Ana in ${memoryCount} notes` : 'Nothing yet'
	};
}

function httpError(status: number) {
	return APIError.httpError(status, new TextEncoder().encode('{"error":"x"}'));
}

/**
 * Answers the event list with `events` and each brief out of `briefs`; an
 * id that isn't there is a 404, and an `APIError` value is thrown.
 */
function stubApi(events: CalendarEvent[], briefs: Record<string, MeetingBrief | APIError> = {}) {
	const request = vi.fn(async (path: string) => {
		if (path.startsWith('/v1/calendar/events?') || path === '/v1/calendar/events') {
			return { events };
		}
		const match = /^\/v1\/calendar\/events\/([^/]+)\/brief$/.exec(path);
		if (match) {
			const answer = briefs[decodeURIComponent(match[1])];
			if (isAPIError(answer)) throw answer;
			if (!answer) throw httpError(404);
			return answer;
		}
		throw new Error(`unexpected ${path}`);
	});
	return { api: { request } as never, request };
}

function briefCalls(request: ReturnType<typeof vi.fn>) {
	return request.mock.calls
		.map(([path]) => path as string)
		.filter((path) => path.endsWith('/brief'));
}

describe('nextMeeting', () => {
	it('picks the soonest timed, confirmed event starting in the next 12 hours', () => {
		const events = [
			event('later', '2026-10-21T15:00:00Z'),
			event('soon', '2026-10-21T09:30:00Z'),
			event('tentative', '2026-10-21T12:00:00Z', { status: 'tentative' })
		];
		expect(nextMeeting(events, NOW)?.id).toBe('soon');
	});

	it('skips all-day, cancelled, under way and past events', () => {
		const events = [
			event('all-day', '2026-10-21T09:10:00Z', { allDay: true }),
			event('cancelled', '2026-10-21T09:20:00Z', { status: 'cancelled' }),
			event('under-way', '2026-10-21T08:45:00Z'),
			event('past', '2026-10-20T15:00:00Z'),
			event('bad-date', 'not a date'),
			event('next', '2026-10-21T11:00:00Z')
		];
		expect(nextMeeting(events, NOW)?.id).toBe('next');
	});

	it('starting right now counts; past the 12-hour window does not', () => {
		expect(nextMeeting([event('now', NOW.toISOString())], NOW)?.id).toBe('now');
		const edge = new Date(NOW.getTime() + NEXT_MEETING_WINDOW_MS).toISOString();
		expect(nextMeeting([event('edge', edge)], NOW)?.id).toBe('edge');
		const beyond = new Date(NOW.getTime() + NEXT_MEETING_WINDOW_MS + 1).toISOString();
		expect(nextMeeting([event('beyond', beyond)], NOW)).toBeNull();
	});

	it('is null with nothing upcoming', () => {
		expect(nextMeeting([], NOW)).toBeNull();
		expect(
			nextMeeting([event('a', '2026-10-21T10:00:00Z', { status: 'cancelled' })], NOW)
		).toBeNull();
	});
});

describe('formatting', () => {
	it('labels attendees by name, then email, and skips blanks', () => {
		expect(attendeeLabel({ name: 'Ana', email: 'ana@example.com' })).toBe('Ana');
		expect(attendeeLabel({ email: 'ben@example.com' })).toBe('ben@example.com');
		expect(attendeeLabel({ name: '  ' })).toBe('');
	});

	it('summarises attendees', () => {
		expect(attendeesSummary([])).toBe('');
		expect(attendeesSummary([{ name: 'Ana' }])).toBe('Ana');
		expect(attendeesSummary([{ name: 'Ana' }, { email: 'ben@example.com' }])).toBe(
			'Ana and ben@example.com'
		);
		expect(attendeesSummary([{ name: 'A' }, { name: 'B' }, { name: 'C' }])).toBe('A, B and C');
		expect(attendeesSummary([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }, {}])).toBe(
			'A, B, C and 1 other'
		);
		expect(
			attendeesSummary([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }, { name: 'E' }])
		).toBe('A, B, C and 2 others');
	});

	it('formats the meeting time as a range', () => {
		const text = formatMeetingTime(
			{ startsAt: '2026-10-21T10:00:00Z', endsAt: '2026-10-21T10:30:00Z' },
			'en-US'
		);
		expect(text).toMatch(/\d{1,2}:00\s*[–-]\s*\d{1,2}:30/);
		expect(formatMeetingTime({ startsAt: 'x', endsAt: 'y' })).toBe('');
	});

	it('reads an absent opt-in as off', () => {
		expect(meetingBriefEnabled(null)).toBe(false);
		expect(meetingBriefEnabled({})).toBe(false);
		expect(meetingBriefEnabled({ meetingBriefEnabled: false })).toBe(false);
		expect(meetingBriefEnabled({ meetingBriefEnabled: true })).toBe(true);
	});

	it('builds the deep-link route and recognises an empty brief', () => {
		expect(meetingBriefPath('ev 1')).toBe('/today?meeting=ev%201');
		expect(hasMemories(null)).toBe(false);
		expect(hasMemories(brief('a', 0))).toBe(false);
		expect(hasMemories(brief('a', 1))).toBe(true);
	});
});

describe('requests', () => {
	it('asks for the server maximum of upcoming events', async () => {
		const { api, request } = stubApi([event('a', '2026-10-21T10:00:00Z')]);
		await expect(fetchUpcomingEvents(api)).resolves.toHaveLength(1);
		expect(request).toHaveBeenCalledWith(`/v1/calendar/events?limit=${EVENTS_LIMIT}`);
	});

	it('reads a 404 as no brief and rethrows anything else', async () => {
		const { api } = stubApi([], { ok: brief('ok'), boom: httpError(500) });
		await expect(fetchMeetingBrief(api, 'ok')).resolves.toMatchObject({
			why: expect.any(String) as unknown
		});
		await expect(fetchMeetingBrief(api, 'gone')).resolves.toBeNull();
		await expect(fetchMeetingBrief(api, 'boom')).rejects.toMatchObject({ statusCode: 500 });
		expect(isNotFound(httpError(404))).toBe(true);
		expect(isNotFound(httpError(500))).toBe(false);
		expect(isNotFound(new Error('404'))).toBe(false);
	});

	it('fetches each brief once, sharing a request in flight and keeping failures', async () => {
		const { api, request } = stubApi([], { a: brief('a'), boom: httpError(500) });
		const cache = new MeetingBriefCache(api);
		const [first, second] = await Promise.all([cache.get('a'), cache.get('a')]);
		expect(first).toBe(second);
		await cache.get('a');
		await expect(cache.get('boom')).rejects.toBeDefined();
		await expect(cache.get('boom')).rejects.toBeDefined();
		await cache.get('gone');
		await cache.get('gone');
		expect(briefCalls(request)).toEqual([
			'/v1/calendar/events/a/brief',
			'/v1/calendar/events/boom/brief',
			'/v1/calendar/events/gone/brief'
		]);
		expect(cache.has('a')).toBe(true);
		expect(cache.has('other')).toBe(false);
	});
});

describe('NextMeetingState', () => {
	const now = () => NOW;

	it("shows the next meeting's brief", async () => {
		const { api } = stubApi(
			[event('b', '2026-10-21T13:00:00Z'), event('a', '2026-10-21T10:00:00Z')],
			{ a: brief('a'), b: brief('b') }
		);
		const { next } = createMeetingBriefs({ api, now });
		expect(next.status).toBe('loading');
		await next.load();
		expect(next.status).toBe('shown');
		expect(next.brief?.event.id).toBe('a');
	});

	it('hides with no upcoming event, without asking for a brief', async () => {
		const { api, request } = stubApi([
			event('all-day', '2026-10-21T10:00:00Z', { allDay: true }),
			event('far', '2026-10-23T10:00:00Z')
		]);
		const { next } = createMeetingBriefs({ api, now });
		await next.load();
		expect(next.status).toBe('hidden');
		expect(next.brief).toBeNull();
		expect(briefCalls(request)).toEqual([]);
	});

	it('hides when the brief has no memories', async () => {
		const { api } = stubApi([event('a', '2026-10-21T10:00:00Z')], { a: brief('a', 0) });
		const { next } = createMeetingBriefs({ api, now });
		await next.load();
		expect(next.status).toBe('hidden');
		expect(next.brief).toBeNull();
	});

	it('hides on a 404 and on a failed load', async () => {
		const gone = stubApi([event('a', '2026-10-21T10:00:00Z')]);
		const first = createMeetingBriefs({ api: gone.api, now });
		await first.next.load();
		expect(first.next.status).toBe('hidden');

		const failing = { request: vi.fn(async () => Promise.reject(httpError(503))) } as never;
		const second = createMeetingBriefs({ api: failing, now });
		await second.next.load();
		expect(second.next.status).toBe('hidden');
	});

	it('reloads the event list but never re-asks for a brief it has', async () => {
		const { api, request } = stubApi([event('a', '2026-10-21T10:00:00Z')], {
			a: brief('a'),
			boom: httpError(500)
		});
		const { next } = createMeetingBriefs({ api, now });
		await next.load();
		await next.load();
		await next.load();
		expect(next.status).toBe('shown');
		expect(briefCalls(request)).toEqual(['/v1/calendar/events/a/brief']);
		expect(request.mock.calls.filter(([path]) => path.includes('?limit='))).toHaveLength(3);
	});

	it('keeps a showing card through a failed background refresh', async () => {
		let fail = false;
		const request = vi.fn(async (path: string) => {
			if (fail) throw httpError(503);
			if (path.endsWith('/brief')) return brief('a');
			return { events: [event('a', '2026-10-21T10:00:00Z')] };
		});
		const { next } = createMeetingBriefs({ api: { request } as never, now });
		await next.load();
		fail = true;
		await next.load();
		expect(next.status).toBe('shown');
		expect(next.brief?.event.id).toBe('a');
	});

	it('moves on when the meeting has started', async () => {
		let clock = NOW;
		const { api } = stubApi(
			[event('a', '2026-10-21T10:00:00Z'), event('b', '2026-10-21T11:00:00Z')],
			{ a: brief('a'), b: brief('b') }
		);
		const { next } = createMeetingBriefs({ api, now: () => clock });
		await next.load();
		expect(next.brief?.event.id).toBe('a');
		clock = new Date('2026-10-21T10:05:00Z');
		await next.load();
		expect(next.brief?.event.id).toBe('b');
	});
});

describe('LinkedMeetingState', () => {
	it("opens one event's brief, even with no memories", async () => {
		const { api } = stubApi([], { a: brief('a', 0) });
		const { linked } = createMeetingBriefs({ api });
		expect(linked.isOpen).toBe(false);
		const opening = linked.open('a');
		expect(linked.isOpen).toBe(true);
		expect(linked.status).toBe('loading');
		await opening;
		expect(linked.status).toBe('loaded');
		expect(linked.brief?.memories).toEqual([]);
		linked.close();
		expect(linked.isOpen).toBe(false);
		expect(linked.status).toBe('idle');
	});

	it('says missing on a 404 and failed on anything else', async () => {
		const { api } = stubApi([], { boom: httpError(500) });
		const { linked } = createMeetingBriefs({ api });
		await linked.open('gone');
		expect(linked.status).toBe('missing');
		await linked.open('boom');
		expect(linked.status).toBe('failed');
	});

	it('shares the cache with the card', async () => {
		const { api, request } = stubApi([event('a', '2026-10-21T10:00:00Z')], { a: brief('a') });
		const { next, linked } = createMeetingBriefs({ api, now: () => NOW });
		await Promise.all([next.load(), linked.open('a')]);
		await linked.open('a');
		expect(next.status).toBe('shown');
		expect(linked.status).toBe('loaded');
		expect(briefCalls(request)).toEqual(['/v1/calendar/events/a/brief']);
	});

	it('ignores an older answer after switching meetings', async () => {
		let release: (value: MeetingBrief) => void = () => {};
		const request = vi.fn((path: string) =>
			path.includes('/slow/')
				? new Promise<MeetingBrief>((resolve) => {
						release = resolve;
					})
				: Promise.resolve(brief('fast'))
		);
		const { linked } = createMeetingBriefs({ api: { request } as never });
		const slow = linked.open('slow');
		await linked.open('fast');
		release(brief('slow'));
		await slow;
		expect(linked.eventId).toBe('fast');
		expect(linked.brief?.event.id).toBe('fast');
	});
});
