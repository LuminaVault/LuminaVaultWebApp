/**
 * The card's lifecycle against a fake API: offered for the newest turn only,
 * cleared on dismiss and on a new turn, and turned into Hermie's confirmation
 * on a successful Confirm — or kept, with the reason, when Confirm fails.
 */
import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { StandingTaskOffer } from './standing-task-offer.svelte';
import type { JobsApi } from './standing-task';

const proposal = {
	isJob: true,
	title: 'Dry spell alert',
	cron: '0 7 * * *',
	spec: 'Check the weather each morning; alert when there are 5 consecutive dry days.'
};

/** Answers each path with the next scripted value; a function is awaited. */
class ScriptedApi implements JobsApi {
	calls: { path: string; options?: RequestOptions }[] = [];
	constructor(private readonly script: Record<string, Array<unknown | (() => Promise<unknown>)>>) {}
	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		const next = this.script[path]?.shift();
		const value = typeof next === 'function' ? await (next as () => Promise<unknown>)() : next;
		if (value instanceof Error) throw value;
		return value as T;
	}
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

describe('StandingTaskOffer', () => {
	it('offers a card for a recurring request, and none otherwise', async () => {
		const api = new ScriptedApi({ '/v1/jobs/detect': [proposal, { isJob: false }] });
		const offer = new StandingTaskOffer(() => api);

		await offer.probe('check the weather every morning');
		expect(offer.proposal).toEqual(proposal);

		await offer.probe('what is the capital of Peru');
		expect(offer.proposal).toBeNull();
	});

	it('drops a classification that lands after a newer turn', async () => {
		const slow = deferred<unknown>();
		const api = new ScriptedApi({
			'/v1/jobs/detect': [() => slow.promise, { isJob: false }]
		});
		const offer = new StandingTaskOffer(() => api);

		const first = offer.probe('check the weather every morning');
		await offer.probe('never mind');
		slow.resolve(proposal);
		await first;

		expect(offer.proposal).toBeNull();
	});

	it('confirms into Hermie’s standing-task message', async () => {
		const api = new ScriptedApi({
			'/v1/jobs/detect': [proposal],
			'/v1/jobs': [{ id: 's1', name: 'job-dry-spell' }]
		});
		const offer = new StandingTaskOffer(() => api);
		await offer.probe('check the weather every morning');

		const message = await offer.confirm();

		expect(api.calls[1]).toMatchObject({ path: '/v1/jobs', options: { method: 'POST' } });
		expect(message).toMatchObject({
			role: 'assistant',
			origin: 'proactive',
			sourceLabel: 'job-dry-spell',
			content: "Got it — I'll watch dry spell and ping you when there are 5 consecutive dry days."
		});
		expect(offer.proposal).toBeNull();
		expect(offer.busy).toBe(false);
	});

	it('keeps the card and says why when Confirm fails', async () => {
		const api = new ScriptedApi({
			'/v1/jobs/detect': [proposal],
			'/v1/jobs': [new Error('The scheduler is down.')]
		});
		const offer = new StandingTaskOffer(() => api);
		await offer.probe('check the weather every morning');

		expect(await offer.confirm()).toBeNull();
		expect(offer.proposal).toEqual(proposal);
		expect(offer.error).toBe('The scheduler is down.');
		expect(offer.busy).toBe(false);
	});

	it('clears on Not now', async () => {
		const api = new ScriptedApi({ '/v1/jobs/detect': [proposal] });
		const offer = new StandingTaskOffer(() => api);
		await offer.probe('check the weather every morning');

		offer.dismiss();

		expect(offer.proposal).toBeNull();
		expect(await offer.confirm()).toBeNull();
		expect(api.calls.map((call) => call.path)).toEqual(['/v1/jobs/detect']);
	});
});
