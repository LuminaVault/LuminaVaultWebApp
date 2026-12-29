/**
 * The save queue against a server that answers when the test says so. Every
 * PUT here is held open until it is resolved or rejected by hand: the bugs
 * this file covers only exist while a save is in flight, and a mock that
 * answers at once cannot show them.
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import { AUTOSAVE_DELAY_MS, sha256Hex } from './editor.js';
import { NoteSaver, RETRY_LIMIT, retryDelayMs, type NoteSaverView } from './note-saver.js';

interface Put {
	body: string;
	ifMatch: string | undefined;
	/** Answers 200; without a sha the client hashes what it sent. */
	ok: (sha256?: string) => void;
	fail: (err: unknown) => void;
}

const conflict = () => APIError.httpError(412, new Uint8Array());
const offline = () => APIError.networkFailure(new TypeError('Failed to fetch'));

/** Lets promise chains and `crypto.subtle` finish; timers stay where they are. */
async function settle() {
	for (let i = 0; i < 20; i++) {
		await new Promise<void>((resolve) => {
			setImmediate(resolve);
		});
	}
}

function harness(initialText = 'one') {
	const puts: Put[] = [];
	const server = { text: initialText };
	const saved: string[] = [];
	const hashes: string[] = [];
	const copies: string[] = [];
	const views: NoteSaverView[] = [];
	const api = {
		request: (_path: string, options: { rawBody: string; headers: Record<string, string> }) =>
			new Promise((resolve, reject) => {
				puts.push({
					body: options.rawBody,
					ifMatch: options.headers['If-Match'],
					ok: (sha256) => resolve(sha256 ? { sha256 } : undefined),
					fail: reject
				});
			}),
		requestText: async () => server.text
	};
	const saver = new NoteSaver({
		api: api as never,
		path: 'inbox/plan.md',
		initialText,
		onView: (view) => views.push(view),
		onSaved: (text, sha256) => {
			saved.push(text);
			hashes.push(sha256);
		},
		keepCopy: async (text) => void copies.push(text)
	});
	return { saver, puts, server, saved, hashes, copies, views };
}

const quoted = async (text: string) => `"${await sha256Hex(text)}"`;

describe('NoteSaver', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		// The real crypto.subtle.digest runs off the main thread, so how many
		// event-loop turns it takes depends on the machine; on CI runners it
		// outlasted settle(). Hash synchronously so settle() is deterministic.
		vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (_algorithm, data) => {
			const bytes = ArrayBuffer.isView(data)
				? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
				: new Uint8Array(data);
			const digest = createHash('sha256').update(bytes).digest();
			return Uint8Array.from(digest).buffer;
		});
	});
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('autosaves after a pause, with If-Match of the text it started from', async () => {
		const { saver, puts, saved } = harness();
		saver.changed('one two');
		expect(saver.status).toBe('dirty');
		vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
		await settle();
		expect(puts).toHaveLength(1);
		expect(puts[0]).toMatchObject({ body: 'one two', ifMatch: await quoted('one') });
		expect(saver.status).toBe('saving');
		puts[0].ok();
		await settle();
		expect(saver.status).toBe('saved');
		expect(saved).toEqual(['one two']);
	});

	it('sends one PUT at a time when several saves are asked for at once', async () => {
		const { saver, puts } = harness();
		saver.changed('a');
		void saver.save();
		await settle();
		expect(puts).toHaveLength(1);

		// Typed on, then Cmd+S and the autosave timer both land mid-save.
		saver.changed('ab');
		void saver.save();
		void saver.save();
		vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
		await settle();
		expect(puts, 'nothing is sent while the first is in flight').toHaveLength(1);

		puts[0].ok('1'.repeat(64));
		await settle();
		expect(puts, 'the waiters do not each send their own').toHaveLength(2);
		expect(puts[1]).toMatchObject({ body: 'ab', ifMatch: `"${'1'.repeat(64)}"` });

		// A third save asked for while the second is in flight waits for it.
		saver.changed('abc');
		void saver.save();
		await settle();
		expect(puts).toHaveLength(2);
		puts[1].ok('2'.repeat(64));
		await settle();
		expect(puts).toHaveLength(3);
		expect(puts[2]).toMatchObject({ body: 'abc', ifMatch: `"${'2'.repeat(64)}"` });
		puts[2].ok();
		await settle();
		expect(saver.status).toBe('saved');
		expect(puts).toHaveLength(3);
	});

	it('a save refused over its own earlier write does not open a merge view', async () => {
		const { saver, puts, server, views } = harness();
		saver.changed('one two');
		void saver.save();
		await settle();
		// The write landed, the answer did not.
		server.text = 'one two';
		puts[0].fail(offline());
		await settle();
		expect(saver.status).toBe('error');

		saver.changed('one two three');
		void saver.save();
		await settle();
		expect(puts[1].ifMatch).toBe(await quoted('one'));
		puts[1].fail(conflict());
		await settle();
		// Sent again as soon as the refused save has finished.
		vi.advanceTimersByTime(0);
		await settle();

		expect(puts, 'sent again against its own write').toHaveLength(3);
		expect(puts[2]).toMatchObject({ body: 'one two three', ifMatch: await quoted('one two') });
		expect(views.some((view) => view.theirs !== null)).toBe(false);
		puts[2].ok();
		await settle();
		expect(saver.status).toBe('saved');
	});

	it('a save refused over someone else’s write shows their version', async () => {
		const { saver, puts, server, views } = harness();
		saver.changed('mine');
		void saver.save();
		await settle();
		server.text = 'theirs';
		puts[0].fail(conflict());
		await settle();
		expect(views.at(-1)).toMatchObject({
			status: 'conflict',
			theirs: 'theirs',
			mineAtConflict: 'mine',
			unchecked: false,
			loadingTheirs: false
		});

		// Keep mine: saved over the version it was compared with.
		void saver.save(true);
		await settle();
		expect(puts[1]).toMatchObject({ body: 'mine', ifMatch: await quoted('theirs') });
		// The answer fails: still a conflict to answer, not a dead end.
		puts[1].fail(offline());
		await settle();
		expect(views.at(-1)).toMatchObject({ status: 'conflict', theirs: 'theirs' });
		expect(views.at(-1)?.errorMessage).toBeTruthy();
	});

	it('still saves, to the same note, when the panel goes away mid-save', async () => {
		const { saver, puts, saved, copies } = harness();
		saver.changed('a');
		void saver.save();
		await settle();
		saver.changed('ab');
		saver.dispose();
		await settle();
		expect(puts).toHaveLength(1);

		puts[0].ok('1'.repeat(64));
		await settle();
		expect(puts).toHaveLength(2);
		expect(puts[1]).toMatchObject({ body: 'ab', ifMatch: `"${'1'.repeat(64)}"` });
		puts[1].ok();
		await settle();
		expect(saved).toEqual(['a', 'ab']);
		expect(copies).toEqual([]);
		expect(vi.getTimerCount(), 'nothing is scheduled for a panel that is gone').toBe(0);
	});

	it.each([
		['a newer version (412)', conflict],
		['no network', offline],
		['a server error', () => APIError.httpError(503, new Uint8Array())],
		['a rate limit', () => APIError.rateLimited(30)],
		['the note gone (404)', () => APIError.httpError(404, new Uint8Array())]
	])('keeps a copy when the save on the way out meets %s', async (_name, error) => {
		const { saver, puts, copies, saved } = harness();
		saver.changed('typed then left');
		saver.dispose();
		await settle();
		expect(puts).toHaveLength(1);
		puts[0].fail(error());
		await settle();
		expect(copies).toEqual(['typed then left']);
		expect(saved).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('keeps one copy, of the newest text, when a save in flight fails after leaving', async () => {
		const { saver, puts, copies } = harness();
		saver.changed('a');
		void saver.save();
		await settle();
		saver.changed('ab');
		saver.dispose();
		puts[0].fail(offline());
		await settle();
		// The save queued on the way out still goes, with the newest text.
		expect(copies).toEqual([]);
		expect(puts).toHaveLength(2);
		expect(puts[1].body).toBe('ab');
		puts[1].fail(offline());
		await settle();
		expect(copies).toEqual(['ab']);
	});

	it.each([
		['a newer version (412)', conflict],
		['no network', offline]
	])(
		'keeps one copy and sends nothing more when a save of the same text is in flight on leaving and meets %s',
		async (_name, error) => {
			const { saver, puts, copies } = harness();
			saver.changed('typed, saved, left');
			void saver.save();
			await settle();
			expect(puts).toHaveLength(1);
			// Nothing newer to send: the save in flight already carries this text.
			saver.dispose();
			puts[0].fail(error());
			await settle();
			vi.runAllTimers();
			await settle();
			expect(copies).toEqual(['typed, saved, left']);
			expect(puts, 'the save queued on the way out stands down').toHaveLength(1);
		}
	);

	it('keeps a copy when the panel goes away with a conflict open', async () => {
		const { saver, puts, server, copies } = harness();
		saver.changed('mine');
		void saver.save();
		await settle();
		server.text = 'theirs';
		puts[0].fail(conflict());
		await settle();
		saver.dispose();
		await settle();
		expect(copies).toEqual(['mine']);
		expect(puts, 'their version is not replaced').toHaveLength(1);
	});

	it('a failed save can be sent again, and is, after a pause', async () => {
		const { saver, puts, views } = harness();
		saver.changed('typed offline');
		vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
		await settle();
		puts[0].fail(offline());
		await settle();
		expect(views.at(-1)).toMatchObject({ status: 'error' });
		expect(views.at(-1)?.errorMessage).toBeTruthy();

		vi.advanceTimersByTime(4_999);
		await settle();
		expect(puts).toHaveLength(1);
		vi.advanceTimersByTime(1);
		await settle();
		expect(puts).toHaveLength(2);
		puts[1].fail(APIError.httpError(502, new Uint8Array()));
		await settle();

		// Second failure in a row: twice the wait.
		vi.advanceTimersByTime(9_999);
		await settle();
		expect(puts).toHaveLength(2);
		vi.advanceTimersByTime(1);
		await settle();
		expect(puts).toHaveLength(3);
		expect(puts[2]).toMatchObject({ body: 'typed offline', ifMatch: await quoted('one') });
		puts[2].ok();
		await settle();
		expect(saver.status).toBe('saved');
		expect(vi.getTimerCount()).toBe(0);
	});

	it('sends a failed save again when the browser comes back online, or on Save', async () => {
		const { saver, puts } = harness();
		saver.changed('typed offline');
		void saver.save();
		await settle();
		puts[0].fail(offline());
		await settle();

		saver.retryNow();
		await settle();
		expect(puts).toHaveLength(2);
		puts[1].fail(offline());
		await settle();
		expect(saver.status).toBe('error');

		// The Save button, enabled for `error`.
		void saver.save();
		await settle();
		expect(puts).toHaveLength(3);
		puts[2].ok();
		await settle();
		expect(saver.status).toBe('saved');

		saver.retryNow();
		await settle();
		expect(puts, 'nothing to send once saved').toHaveLength(3);
	});

	it('does not keep sending a save the server has refused for good', async () => {
		const { saver, puts } = harness();
		saver.changed('too much');
		void saver.save();
		await settle();
		puts[0].fail(APIError.httpError(413, new Uint8Array()));
		await settle();
		expect(saver.status).toBe('error');
		expect(vi.getTimerCount()).toBe(0);

		// Typing on tries again, as any edit does.
		saver.changed('less');
		vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
		await settle();
		expect(puts).toHaveLength(2);
	});

	it('backs off, honours Retry-After, and gives up after a few tries', () => {
		expect(retryDelayMs(offline(), 0)).toBe(5_000);
		expect(retryDelayMs(offline(), 1)).toBe(10_000);
		expect(retryDelayMs(offline(), 5)).toBe(60_000);
		expect(retryDelayMs(offline(), RETRY_LIMIT)).toBeNull();
		expect(retryDelayMs(APIError.rateLimited(12), 0)).toBe(12_000);
		expect(retryDelayMs(APIError.rateLimited(null), 1)).toBe(10_000);
		expect(retryDelayMs(APIError.rateLimited(3600), 0)).toBe(60_000);
		expect(retryDelayMs(APIError.httpError(500, new Uint8Array()), 0)).toBe(5_000);
		expect(retryDelayMs(APIError.httpError(400, new Uint8Array()), 0)).toBeNull();
		expect(retryDelayMs(APIError.unauthorized(), 0)).toBeNull();
		expect(retryDelayMs(new Error('boom'), 0)).toBeNull();
	});

	it('saves an emptied note as a single newline', async () => {
		const { saver, puts, saved } = harness('all of it');
		saver.changed('');
		void saver.save();
		await settle();
		expect(puts[0]).toMatchObject({ body: '\n', ifMatch: await quoted('all of it') });
		puts[0].ok();
		await settle();
		expect(saver.status).toBe('saved');
		expect(saved, 'the page is told what the server holds').toEqual(['\n']);

		// The next save is made against the bytes that were stored.
		saver.changed('again');
		void saver.save();
		await settle();
		expect(puts[1]).toMatchObject({ body: 'again', ifMatch: await quoted('\n') });
	});

	it('an emptied note refused over an equally empty one is simply saved', async () => {
		const { saver, puts, server, views } = harness('all of it');
		saver.changed('');
		void saver.save();
		await settle();
		server.text = '\n';
		puts[0].fail(conflict());
		await settle();
		expect(views.at(-1)).toMatchObject({ status: 'saved', theirs: null });
	});

	describe('hands over the hash of the version now on the server', () => {
		it('after a save: the server’s, not one taken from the text', async () => {
			const { saver, puts, hashes } = harness();
			saver.changed('one two');
			void saver.save();
			await settle();
			puts[0].ok('from-the-server');
			await settle();
			expect(hashes).toEqual(['from-the-server']);
		});

		it('after a save on the way out', async () => {
			const { saver, puts, hashes } = harness();
			saver.changed('one two');
			saver.dispose();
			await settle();
			puts[0].ok('late');
			await settle();
			expect(hashes).toEqual(['late']);
		});

		it('when the refused text is already there', async () => {
			const { saver, puts, server, saved, hashes } = harness();
			saver.changed('same');
			void saver.save();
			await settle();
			server.text = 'same';
			puts[0].fail(conflict());
			await settle();
			expect(saved).toEqual(['same']);
			expect(hashes).toEqual([await sha256Hex('same')]);
		});

		it('when an earlier save of its own turns out to have landed', async () => {
			const { saver, puts, server, saved, hashes } = harness();
			saver.changed('one two');
			void saver.save();
			await settle();
			server.text = 'one two';
			puts[0].fail(offline());
			await settle();
			saver.changed('one two three');
			void saver.save();
			await settle();
			puts[1].fail(conflict());
			await settle();
			expect(saved).toEqual(['one two']);
			expect(hashes).toEqual([await sha256Hex('one two')]);
		});

		it('when their version is taken', async () => {
			const { saver, puts, server, saved, hashes } = harness();
			saver.changed('mine');
			void saver.save();
			await settle();
			server.text = 'theirs';
			puts[0].fail(conflict());
			await settle();
			expect(hashes).toEqual([]);
			expect(saver.takeTheirs()).toBe('theirs');
			expect(saved).toEqual(['theirs']);
			expect(hashes).toEqual([await sha256Hex('theirs')]);
		});
	});
});
