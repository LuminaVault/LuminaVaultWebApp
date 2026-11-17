import { describe, expect, it, vi } from 'vitest';

vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { APIError } from '#lib/api/errors.js';
import {
	BRIEF_EMPTY,
	cardCommitments,
	cardCountLabel,
	cardKind,
	COMMITMENT_DUPLICATE,
	COMMITMENT_FAILED,
	commitmentFailure,
	FEEDBACK_FAILED,
	fetchBrief,
	formatBriefDate,
	formatDue,
	isConflict,
	isMorning,
	refMemoryId,
	sendCardFeedback,
	updateCommitment,
	type Brief,
	type Commitment
} from './brief';
import { BriefState, CommitmentList } from './brief-state.svelte';

const loops: Commitment[] = [
	{
		id: 'c-1',
		text: 'Send Ana the deck',
		state: 'open',
		surfacedCount: 1,
		dueAt: '2026-10-24T12:00:00Z',
		createdAt: '2026-10-18T09:00:00Z'
	},
	{
		id: 'c-2',
		text: 'Book the dentist',
		state: 'open',
		surfacedCount: 0,
		createdAt: '2026-10-17T09:00:00Z'
	}
];

const brief: Brief = {
	id: 'brief-1',
	date: '2026-10-20',
	createdAt: '2026-10-20T06:00:00Z',
	endNote: "That's it for today.",
	cards: [
		{
			id: 'today',
			kind: 'today',
			title: 'Today',
			body: '- 10:00 Standup',
			why: '1 event',
			refs: []
		},
		{
			id: 'openLoops',
			kind: 'openLoops',
			title: 'Open loops',
			body: '- Send Ana the deck\n- Book the dentist',
			why: 'You said you would',
			refs: [
				{ kind: 'commitment', id: 'c-2' },
				{ kind: 'commitment', id: 'c-1' }
			]
		},
		{
			id: 'toRevisit',
			kind: 'toRevisit',
			title: 'To revisit',
			body: 'Advisory locks',
			refs: [{ kind: 'memory', id: 'mem-9' }]
		}
	]
};

function notifier() {
	return { success: vi.fn(), error: vi.fn() };
}

function httpError(status: number) {
	return APIError.httpError(status, new TextEncoder().encode('{"error":"conflict"}'));
}

/** Answers the brief and commitment reads; `write` answers everything else. */
function stubApi(
	write: (
		path: string,
		init?: { method?: string; body?: unknown }
	) => Promise<unknown> = async () => ({}),
	read: { brief?: Brief | null; commitments?: Commitment[] } = {}
) {
	const request = vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
		if (!init?.method && path.startsWith('/v1/me/brief')) {
			return { brief: read.brief === undefined ? brief : read.brief };
		}
		if (!init?.method && path.startsWith('/v1/me/commitments')) {
			return { items: read.commitments ?? loops };
		}
		return write(path, init);
	});
	return { api: { request } as never, request };
}

describe('brief helpers', () => {
	it('treats an unknown card kind as other', () => {
		expect(cardKind('openLoops')).toBe('openLoops');
		expect(cardKind('weather')).toBe('weather');
		expect(cardKind('meeting')).toBe('other');
		expect(cardKind('')).toBe('other');
	});

	it('counts cards and knows the morning', () => {
		expect(cardCountLabel(1)).toBe('1 card');
		expect(cardCountLabel(4)).toBe('4 cards');
		expect(isMorning(new Date(2026, 9, 20, 11, 59))).toBe(true);
		expect(isMorning(new Date(2026, 9, 20, 12, 0))).toBe(false);
		expect(isMorning(new Date(2026, 9, 20, 0, 5))).toBe(true);
	});

	it('formats the brief day as a local date, never the day before', () => {
		expect(formatBriefDate('2026-10-20', 'en-US')).toBe('Tuesday, October 20');
		expect(formatBriefDate('not a date', 'en-US')).toBe('');
		expect(formatDue('2026-10-24T12:00:00Z', 'en-US')).toBe('Due Oct 24');
		expect(formatDue(undefined)).toBe('');
	});

	it('opens memory refs and nothing else', () => {
		expect(refMemoryId({ kind: 'memory', id: 'mem-9' })).toBe('mem-9');
		expect(refMemoryId({ kind: 'commitment', id: 'c-1' })).toBeNull();
		expect(refMemoryId({ kind: 'event', id: 'ev-1' })).toBeNull();
	});

	it("lists the card's commitments in the card's order, only while open", () => {
		const card = brief.cards[1];
		expect(cardCommitments(card, loops).map((item) => item.id)).toEqual(['c-2', 'c-1']);
		expect(cardCommitments(card, [loops[0]]).map((item) => item.id)).toEqual(['c-1']);
		expect(cardCommitments(brief.cards[0], loops)).toEqual([]);
	});

	it('tells a 409 apart from other failures', () => {
		expect(isConflict(httpError(409))).toBe(true);
		expect(isConflict(httpError(500))).toBe(false);
		expect(isConflict(new Error('409'))).toBe(false);
		expect(commitmentFailure(httpError(409))).toBe(COMMITMENT_DUPLICATE);
		expect(commitmentFailure(httpError(500))).toBe(COMMITMENT_FAILED);
	});
});

describe('brief requests', () => {
	it('reads the brief, and null when there is none', async () => {
		expect(await fetchBrief(stubApi().api)).toEqual(brief);
		expect(await fetchBrief(stubApi(undefined, { brief: null }).api)).toBeNull();
		const { api, request } = stubApi();
		await fetchBrief(api, '2026-10-19');
		expect(request).toHaveBeenCalledWith('/v1/me/brief?date=2026-10-19');
	});

	it('posts card feedback and patches a commitment state', async () => {
		const { api, request } = stubApi();
		await sendCardFeedback(api, 'brief-1', 'openLoops', 'down');
		expect(request).toHaveBeenCalledWith('/v1/me/brief/brief-1/cards/openLoops/feedback', {
			method: 'POST',
			body: { action: 'down' }
		});
		await updateCommitment(api, 'c-1', 'done');
		expect(request).toHaveBeenCalledWith('/v1/me/commitments/c-1', {
			method: 'PATCH',
			body: { state: 'done' }
		});
	});
});

describe('BriefState', () => {
	it('loads the cards in server order, then the open commitments they name', async () => {
		const { api, request } = stubApi();
		const state = new BriefState({ api, notify: notifier() });
		await state.load();

		expect(state.status).toBe('loaded');
		expect(state.cards.map((card) => card.id)).toEqual(['today', 'openLoops', 'toRevisit']);
		expect(state.openCommitments).toEqual(loops);
		expect(request).toHaveBeenCalledWith('/v1/me/commitments?state=open');
	});

	it('loads an empty day without asking for commitments', async () => {
		const { api, request } = stubApi(undefined, { brief: null });
		const state = new BriefState({ api, notify: notifier() });
		await state.load();

		expect(state.status).toBe('loaded');
		expect(state.brief).toBeNull();
		expect(state.cards).toEqual([]);
		expect(request).toHaveBeenCalledTimes(1);
		expect(BRIEF_EMPTY).toMatch(/No brief yet/);
	});

	it('marks a first failed load as failed', async () => {
		const request = vi.fn(async () => {
			throw httpError(500);
		});
		const state = new BriefState({ api: { request } as never, notify: notifier() });
		await state.load();
		expect(state.status).toBe('failed');
	});

	it('marks a reaction at once and keeps it on success, without a toast', async () => {
		const notify = notifier();
		let resolveSend: (value: unknown) => void = () => {};
		const { api, request } = stubApi(
			() =>
				new Promise((resolve) => {
					resolveSend = resolve;
				})
		);
		const state = new BriefState({ api, notify });
		await state.load();

		const pending = state.react('today', 'up');
		expect(state.reactions.today).toBe('up');
		resolveSend({});
		expect(await pending).toBe(true);
		expect(state.reactions.today).toBe('up');
		expect(notify.success).not.toHaveBeenCalled();
		expect(request).toHaveBeenCalledWith('/v1/me/brief/brief-1/cards/today/feedback', {
			method: 'POST',
			body: { action: 'up' }
		});
	});

	it('restores the previous reaction and says so when the server refuses', async () => {
		const notify = notifier();
		let fail = false;
		const { api } = stubApi(async () => {
			if (fail) throw httpError(500);
			return {};
		});
		const state = new BriefState({ api, notify });
		await state.load();
		await state.react('today', 'up');

		fail = true;
		expect(await state.react('today', 'down')).toBe(false);
		expect(state.reactions.today).toBe('up');
		expect(notify.error).toHaveBeenCalledWith(FEEDBACK_FAILED, expect.anything());
	});

	it('does not resend the reaction a card already has', async () => {
		const { api, request } = stubApi();
		const state = new BriefState({ api, notify: notifier() });
		await state.load();
		await state.react('today', 'up');
		await state.react('today', 'up');
		expect(request.mock.calls.filter(([path]) => path.endsWith('/feedback'))).toHaveLength(1);
	});

	it('hides a dismissed card, and puts it back in place on failure', async () => {
		const notify = notifier();
		let fail = false;
		const { api } = stubApi(async () => {
			if (fail) throw httpError(500);
			return {};
		});
		const state = new BriefState({ api, notify });
		await state.load();

		expect(await state.react('toRevisit', 'dismiss')).toBe(true);
		expect(state.cards.map((card) => card.id)).toEqual(['today', 'openLoops']);

		fail = true;
		const pending = state.react('openLoops', 'dismiss');
		expect(state.cards.map((card) => card.id)).toEqual(['today']);
		expect(await pending).toBe(false);
		expect(state.cards.map((card) => card.id)).toEqual(['today', 'openLoops']);
		expect(notify.error).toHaveBeenCalledWith(FEEDBACK_FAILED, expect.anything());
	});

	it('ignores a card it does not have', async () => {
		const { api, request } = stubApi();
		const state = new BriefState({ api, notify: notifier() });
		await state.load();
		expect(await state.react('nope', 'up')).toBe(false);
		expect(request.mock.calls.some(([path]) => path.endsWith('/feedback'))).toBe(false);
	});

	it('marks a commitment done or dropped from the card', async () => {
		const notify = notifier();
		const { api, request } = stubApi();
		const state = new BriefState({ api, notify });
		await state.load();

		expect(await state.closeCommitment('c-1', 'done')).toBe(true);
		expect(state.openCommitments.map((item) => item.id)).toEqual(['c-2']);
		expect(notify.success).toHaveBeenLastCalledWith('Marked done');

		expect(await state.closeCommitment('c-2', 'dropped')).toBe(true);
		expect(state.openCommitments).toEqual([]);
		expect(notify.success).toHaveBeenLastCalledWith('Dropped');
		expect(request).toHaveBeenCalledWith('/v1/me/commitments/c-2', {
			method: 'PATCH',
			body: { state: 'dropped' }
		});
	});

	it('puts a commitment back when the server refuses', async () => {
		const notify = notifier();
		const { api } = stubApi(async () => {
			throw httpError(500);
		});
		const state = new BriefState({ api, notify });
		await state.load();

		expect(await state.closeCommitment('c-1', 'done')).toBe(false);
		expect(state.openCommitments.map((item) => item.id)).toEqual(['c-1', 'c-2']);
		expect(notify.error).toHaveBeenCalledWith(COMMITMENT_FAILED, expect.anything());
	});
});

describe('CommitmentList', () => {
	const done: Commitment = {
		id: 'c-3',
		text: 'Renew the passport',
		state: 'done',
		surfacedCount: 2,
		createdAt: '2026-10-01T09:00:00Z',
		doneAt: '2026-10-10T09:00:00Z'
	};

	it('reads the list for the chosen state', async () => {
		const { api, request } = stubApi(undefined, { commitments: [done] });
		const list = new CommitmentList({ api, notify: notifier() });
		await list.show('done');

		expect(list.filter).toBe('done');
		expect(list.status).toBe('loaded');
		expect(list.items).toEqual([done]);
		expect(request).toHaveBeenCalledWith('/v1/me/commitments?state=done');
	});

	it('keeps only the latest tab when answers arrive out of order', async () => {
		const answers: Record<string, (value: unknown) => void> = {};
		const request = vi.fn(
			(path: string) =>
				new Promise((resolve) => {
					answers[path] = resolve;
				})
		);
		const list = new CommitmentList({ api: { request } as never, notify: notifier() });
		const first = list.show('open');
		const second = list.show('done');
		answers['/v1/me/commitments?state=done']({ items: [done] });
		answers['/v1/me/commitments?state=open']({ items: loops });
		await Promise.all([first, second]);

		expect(list.filter).toBe('done');
		expect(list.items).toEqual([done]);
	});

	it('moves one out of the list and tells the brief', async () => {
		const onchange = vi.fn();
		const notify = notifier();
		const { api } = stubApi();
		const list = new CommitmentList({ api, notify, onchange });
		await list.show('open');

		expect(await list.move('c-2', 'dropped')).toBe(true);
		expect(list.items.map((item) => item.id)).toEqual(['c-1']);
		expect(notify.success).toHaveBeenCalledWith('Dropped');
		expect(onchange).toHaveBeenCalledTimes(1);
	});

	it('says a reopen would duplicate an open one on a 409, and puts it back', async () => {
		const onchange = vi.fn();
		const notify = notifier();
		const { api } = stubApi(
			async () => {
				throw httpError(409);
			},
			{ commitments: [done] }
		);
		const list = new CommitmentList({ api, notify, onchange });
		await list.show('done');

		expect(await list.move('c-3', 'open')).toBe(false);
		expect(list.items).toEqual([done]);
		expect(notify.error).toHaveBeenCalledWith(COMMITMENT_DUPLICATE, expect.anything());
		expect(onchange).not.toHaveBeenCalled();
	});

	it('does nothing for a move to the state already shown', async () => {
		const { api, request } = stubApi();
		const list = new CommitmentList({ api, notify: notifier() });
		await list.show('open');
		expect(await list.move('c-1', 'open')).toBe(false);
		expect(request).toHaveBeenCalledTimes(1);
	});
});
