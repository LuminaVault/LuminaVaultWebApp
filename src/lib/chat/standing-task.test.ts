import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import {
	jobCreateRequest,
	createJob,
	detectJob,
	isActionable,
	jobConfirmationText,
	jobSourceLabel,
	triggerClause,
	watchSubject,
	type JobsApi
} from './standing-task';

class FakeApi implements JobsApi {
	calls: { path: string; options?: RequestOptions }[] = [];
	constructor(private readonly reply: (path: string) => unknown) {}
	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		const value = this.reply(path);
		if (value instanceof Error) throw value;
		return value as T;
	}
}

const weather = {
	isJob: true,
	title: 'Dry spell alert',
	cron: '0 7 * * *',
	scheduleHuman: 'Every day at 7:00 AM',
	domain: 'life',
	spec: 'Check the weather forecast each morning; alert me when there are 5 consecutive dry days.'
};

describe('detectJob', () => {
	it('posts the turn and returns an actionable proposal', async () => {
		const api = new FakeApi(() => weather);
		expect(await detectJob(api, 'check the weather every morning')).toEqual(weather);
		expect(api.calls).toEqual([
			{
				path: '/v1/jobs/detect',
				options: { method: 'POST', body: { text: 'check the weather every morning' } }
			}
		]);
	});

	it('fails closed', async () => {
		expect(await detectJob(new FakeApi(() => ({ isJob: false })), 'hi')).toBeNull();
		expect(await detectJob(new FakeApi(() => ({ ...weather, cron: '' })), 'x')).toBeNull();
		expect(await detectJob(new FakeApi(() => new Error('502')), 'x')).toBeNull();
	});
});

describe('isActionable', () => {
	it('needs a job, a cron and a spec', () => {
		expect(isActionable(weather)).toBe(true);
		expect(isActionable({ ...weather, isJob: false })).toBe(false);
		expect(isActionable({ ...weather, spec: '  ' })).toBe(false);
		expect(isActionable({ isJob: true, cron: '0 7 * * *' })).toBe(false);
		expect(isActionable(null)).toBe(false);
	});
});

describe('createJob', () => {
	it('sends the create request iOS sends', async () => {
		const api = new FakeApi(() => ({ id: 's1', name: 'job-dry-spell' }));
		await createJob(api, weather);
		expect(api.calls[0]).toEqual({
			path: '/v1/jobs',
			options: {
				method: 'POST',
				body: { title: 'Dry spell alert', cron: '0 7 * * *', domain: 'life', spec: weather.spec }
			}
		});
	});

	it('titles an untitled job and leaves out an absent domain', async () => {
		const api = new FakeApi(() => ({}));
		await createJob(api, { isJob: true, cron: '0 9 * * 1', spec: 'Summarise AI news' });
		expect(api.calls[0].options?.body).toEqual({
			title: 'Job',
			cron: '0 9 * * 1',
			spec: 'Summarise AI news'
		});
	});
});

describe('confirmation copy', () => {
	it('uses the spec’s own trigger', () => {
		expect(jobConfirmationText(weather)).toBe(
			"Got it — I'll watch dry spell and ping you when there are 5 consecutive dry days."
		);
		expect(
			jobConfirmationText({
				...weather,
				title: 'AAPL price',
				spec: 'Watch AAPL and let me know if it drops below $180'
			})
		).toBe("Got it — I'll watch AAPL price and ping you when it drops below $180.");
	});

	it('falls back to the schedule when the spec has no trigger', () => {
		expect(
			jobConfirmationText({
				isJob: true,
				title: 'AI news digest',
				cron: '0 9 * * 1',
				spec: 'Summarise the week in AI.'
			})
		).toBe("Got it — I'll watch AI news and ping you every Monday at 9:00.");
	});

	it('reads trigger clauses', () => {
		expect(triggerClause('check the weather; alert when 5 consecutive dry days')).toBe(
			'5 consecutive dry days'
		);
		expect(triggerClause('Notify me whenever a new paper lands.')).toBe('a new paper lands');
		expect(triggerClause('Tell me if the build breaks, then stop')).toBe('the build breaks');
		expect(triggerClause('Summarise the news')).toBeNull();
	});

	it('names what is being watched', () => {
		expect(watchSubject('Weather watch')).toBe('weather');
		expect(watchSubject('Dry spell alert')).toBe('dry spell');
		expect(watchSubject('Alert')).toBe('alert');
		expect(watchSubject('NBA scores')).toBe('NBA scores');
		expect(watchSubject(undefined)).toBe('this');
	});

	it('captions the confirmation as a standing task', () => {
		expect(jobSourceLabel({ name: 'job-dry-spell' })).toBe('job-dry-spell');
		expect(jobSourceLabel({ name: 'weather' })).toBe('job');
		expect(jobSourceLabel(null)).toBe('job');
	});
});

describe('the job links back to its chat', () => {
	const proposal = {
		isJob: true,
		title: 'Weekly review',
		cron: '0 9 * * 1',
		spec: 'Summarize the week'
	};

	it('sends the conversation the job was proposed in', () => {
		expect(jobCreateRequest(proposal, 'conv-1').conversationId).toBe('conv-1');
	});

	it('sends nothing when there is no conversation yet', () => {
		expect('conversationId' in jobCreateRequest(proposal, null)).toBe(false);
	});
});
