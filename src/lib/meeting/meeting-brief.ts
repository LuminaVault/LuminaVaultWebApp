/**
 * The pre-meeting brief: the notes that bear on one upcoming meeting.
 *
 * - `GET /v1/calendar/events?limit=` → the tenant's non-cancelled events
 *   ending at or after now, soonest first, from the server's sync cache.
 * - `GET /v1/calendar/events/{id}/brief` → `{ event, memories, why }`, or a
 *   404 for an event that isn't in the caller's calendar. Without a push
 *   already sent for the event it costs one embedding call and counts against
 *   the per-user query rate limit, so each event's brief is fetched at most
 *   once per page (`MeetingBriefCache`).
 *
 * The opt-in (`meetingBriefEnabled` on `/v1/me/apns-categories`) only governs
 * the phone push, sent 25–35 minutes before a timed meeting when at least one
 * note matches. The web card shows regardless. The push's deep link,
 * `luminavault://meeting/<eventId>`, is `/today?meeting=<eventId>` here.
 */

import type { ApiClient } from '#lib/api/client.js';
import { isAPIError } from '#lib/api/errors.js';
import { MEETING_PARAM, meetingBriefPath } from '#lib/navigation/deep-links.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { components } from '#lib/types/generated/api.js';

export type CalendarEvent = components['schemas']['CalendarEventDTO'];
export type CalendarEventsResponse = components['schemas']['CalendarEventsResponse'];
export type MeetingBrief = components['schemas']['MeetingBriefResponse'];
export type MeetingBriefEvent = components['schemas']['MeetingBriefEventDTO'];
export type MeetingBriefMemory = components['schemas']['MeetingBriefMemoryDTO'];
export type MeetingAttendee = components['schemas']['CalendarAttendeeDTO'];
/** The deep-link route lives with the other app links; re-exported for `/today`. */
export { MEETING_PARAM, meetingBriefPath };

export type APNSCategoryPrefs = components['schemas']['APNSCategoryPrefsResponse'];

/** What the requests need: one method of `ApiClient`, so tests can stub it. */
export type MeetingApi = Pick<ApiClient, 'request'>;

/** The real clock; state takes a `now` so tests can pin it. */
export function systemNow(): Date {
	return new Date();
}

/** How far ahead the "Next meeting" card looks. */
export const NEXT_MEETING_WINDOW_MS = 12 * 60 * 60 * 1000;

/** The server's maximum; enough to see past a run of all-day events. */
export const EVENTS_LIMIT = 50;

export const MEETING_BRIEF_MISSING = "That meeting isn't in your calendar any more.";
export const MEETING_BRIEF_FAILED = "Couldn't load the brief for that meeting.";

function startTime(event: Pick<CalendarEvent, 'startsAt'>): number {
	return new Date(event.startsAt).getTime();
}

/**
 * The next timed, non-cancelled event that starts between now and
 * `NEXT_MEETING_WINDOW_MS` from now, or `null`. One already under way is not
 * "next": the brief is for walking in prepared.
 */
export function nextMeeting(
	events: readonly CalendarEvent[],
	now: Date = new Date()
): CalendarEvent | null {
	const from = now.getTime();
	const until = from + NEXT_MEETING_WINDOW_MS;
	let next: CalendarEvent | null = null;
	for (const event of events) {
		if (event.allDay || event.status === 'cancelled') continue;
		const start = startTime(event);
		if (Number.isNaN(start) || start < from || start > until) continue;
		if (!next || start < startTime(next)) next = event;
	}
	return next;
}

/** A name when there is one, else the email; `''` for neither. */
export function attendeeLabel(attendee: MeetingAttendee): string {
	return attendee.name?.trim() || attendee.email?.trim() || '';
}

/** "Ana, Ben and 2 others", from the first three named attendees. */
export function attendeesSummary(attendees: readonly MeetingAttendee[], shown = 3): string {
	const labels = attendees.map(attendeeLabel).filter((label) => label.length > 0);
	if (labels.length === 0) return '';
	if (labels.length <= shown) {
		if (labels.length === 1) return labels[0];
		return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
	}
	const rest = labels.length - shown;
	return `${labels.slice(0, shown).join(', ')} and ${rest} ${rest === 1 ? 'other' : 'others'}`;
}

/** "10:30 – 11:00 AM" style, in the viewer's own timezone. */
export function formatMeetingTime(
	event: Pick<MeetingBriefEvent, 'startsAt' | 'endsAt'>,
	locale?: string
): string {
	const start = new Date(event.startsAt);
	const end = new Date(event.endsAt);
	if (Number.isNaN(start.getTime())) return '';
	const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
	if (Number.isNaN(end.getTime())) return time.format(start);
	return time.formatRange(start, end);
}

/** A brief worth a card: at least one note passed the server's floor. */
export function hasMemories(brief: MeetingBrief | null): brief is MeetingBrief {
	return brief !== null && brief.memories.length > 0;
}

/** A 404 from the brief endpoint: no such event in this calendar. */
export function isNotFound(error: unknown): boolean {
	return isAPIError(error) && error.kind === 'httpError' && error.statusCode === 404;
}

/** The meeting-brief opt-in, read the way the server says to: absent is off. */
export function meetingBriefEnabled(prefs: Partial<APNSCategoryPrefs> | null | undefined): boolean {
	return prefs?.meetingBriefEnabled === true;
}

export async function fetchUpcomingEvents(api: MeetingApi): Promise<CalendarEvent[]> {
	const response = await api.request<CalendarEventsResponse>(
		parityEndpoints.calendar.events({ limit: EVENTS_LIMIT })
	);
	return response.events ?? [];
}

/** The brief, or `null` for a 404. Anything else throws. */
export async function fetchMeetingBrief(
	api: MeetingApi,
	eventId: string
): Promise<MeetingBrief | null> {
	try {
		return await api.request<MeetingBrief>(parityEndpoints.calendar.brief(eventId));
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
}

/**
 * One request per event id for the life of the page. The promise is what is
 * kept, so two callers asking at once (the card and a deep link to the same
 * meeting) share one request, and a failure is kept too: retrying on every
 * background refresh is exactly the loop the rate limit is there to stop.
 */
export class MeetingBriefCache {
	#api: MeetingApi;
	#briefs = new Map<string, Promise<MeetingBrief | null>>();

	constructor(api: MeetingApi) {
		this.#api = api;
	}

	get(eventId: string): Promise<MeetingBrief | null> {
		let pending = this.#briefs.get(eventId);
		if (!pending) {
			pending = fetchMeetingBrief(this.#api, eventId);
			this.#briefs.set(eventId, pending);
		}
		return pending;
	}

	has(eventId: string): boolean {
		return this.#briefs.has(eventId);
	}
}
