/**
 * The pre-meeting brief as live state, for `/today`:
 *
 * - `NextMeetingState` — the "Next meeting" card. Picks the next timed,
 *   non-cancelled event in the next 12 hours and shows its brief only when at
 *   least one note matched. Reloading (the page's background revalidation)
 *   re-reads the event list, which is cheap, but never re-asks for a brief it
 *   already has.
 * - `LinkedMeetingState` — `/today?meeting=<id>`, the web twin of the push's
 *   `luminavault://meeting/<id>`. Shows that one event's brief, whatever its
 *   time, including "nothing matches" and "no such meeting".
 *
 * Both read through one `MeetingBriefCache`, so the card and a deep link to
 * the same meeting cost one request between them.
 */

import {
	fetchUpcomingEvents,
	hasMemories,
	MeetingBriefCache,
	nextMeeting,
	systemNow,
	type MeetingApi,
	type MeetingBrief
} from './meeting-brief';

export interface MeetingBriefsOptions {
	api: MeetingApi;
	/** The clock, so tests can pin it. */
	now?: () => Date;
}

export class NextMeetingState {
	/** `hidden` covers no meeting, no matching notes, and a failed load alike. */
	status = $state<'loading' | 'shown' | 'hidden'>('loading');
	brief = $state<MeetingBrief | null>(null);

	#api: MeetingApi;
	#cache: MeetingBriefCache;
	#now: () => Date;
	#generation = 0;

	constructor(api: MeetingApi, cache: MeetingBriefCache, now: () => Date) {
		this.#api = api;
		this.#cache = cache;
		this.#now = now;
	}

	async load(): Promise<void> {
		const generation = ++this.#generation;
		let brief: MeetingBrief | null = null;
		try {
			const next = nextMeeting(await fetchUpcomingEvents(this.#api), this.#now());
			if (next) brief = await this.#cache.get(next.id);
		} catch {
			// A failed refresh keeps a card that is already showing.
			if (generation !== this.#generation || this.status === 'shown') return;
		}
		// A slower, older load must not overwrite a newer one.
		if (generation !== this.#generation) return;
		if (hasMemories(brief)) {
			this.brief = brief;
			this.status = 'shown';
		} else {
			this.brief = null;
			this.status = 'hidden';
		}
	}
}

export class LinkedMeetingState {
	eventId = $state<string | null>(null);
	status = $state<'idle' | 'loading' | 'loaded' | 'missing' | 'failed'>('idle');
	brief = $state<MeetingBrief | null>(null);

	#cache: MeetingBriefCache;

	constructor(cache: MeetingBriefCache) {
		this.#cache = cache;
	}

	get isOpen(): boolean {
		return this.eventId !== null;
	}

	async open(eventId: string): Promise<void> {
		if (this.eventId === eventId && this.status !== 'idle') return;
		this.eventId = eventId;
		this.brief = null;
		this.status = 'loading';
		try {
			const brief = await this.#cache.get(eventId);
			if (this.eventId !== eventId) return;
			this.brief = brief;
			this.status = brief ? 'loaded' : 'missing';
		} catch {
			if (this.eventId !== eventId) return;
			this.status = 'failed';
		}
	}

	close(): void {
		this.eventId = null;
		this.brief = null;
		this.status = 'idle';
	}
}

export interface MeetingBriefs {
	next: NextMeetingState;
	linked: LinkedMeetingState;
	cache: MeetingBriefCache;
}

export function createMeetingBriefs(options: MeetingBriefsOptions): MeetingBriefs {
	const cache = new MeetingBriefCache(options.api);
	const now = options.now ?? systemNow;
	return {
		cache,
		next: new NextMeetingState(options.api, cache, now),
		linked: new LinkedMeetingState(cache)
	};
}
