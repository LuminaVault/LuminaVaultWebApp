import { describe, expect, it, vi } from 'vitest';
import {
	AssistantActions,
	assistantScreenPath,
	parseAssistantAction,
	type AssistantAction,
	type AssistantResolution,
	type AssistantResource
} from './assistant-actions.svelte';

const space = '0b0f6f2e-58c6-4f0a-9d6e-2f5a2a1c9d11';

function done(overrides: Partial<AssistantAction> = {}): AssistantAction {
	return {
		id: crypto.randomUUID(),
		kind: 'done',
		summary: 'Created the space Health',
		resource: { kind: 'space', id: space, change: 'created' },
		...overrides
	};
}

function ask(overrides: Partial<AssistantAction> = {}): AssistantAction {
	return {
		id: crypto.randomUUID(),
		kind: 'needsConfirm',
		summary: 'Delete the space Recipes?',
		resource: { kind: 'space', id: space, change: 'deleted' },
		...overrides
	};
}

function store(answer: AssistantResolution | Error = { status: 'confirmed', message: 'Done.' }) {
	const request = vi.fn(async () => {
		if (answer instanceof Error) throw answer;
		return answer;
	});
	const changes: AssistantResource[] = [];
	const actions = new AssistantActions(
		() => ({ request }) as never,
		(resource) => changes.push(resource)
	);
	return { actions, request, changes };
}

describe('AssistantActions', () => {
	it('shows a chip for a change and asks for a reload at once', () => {
		const { actions, changes } = store();
		const action = done();

		actions.receive(action);
		actions.receive(action);

		expect(actions.chips).toEqual([action]);
		expect(actions.cards).toEqual([]);
		expect(changes).toEqual([{ kind: 'space', id: space, change: 'created' }]);
	});

	it('changes nothing for a card until the server confirms it', async () => {
		const { actions, request, changes } = store({ status: 'confirmed', message: 'Deleted.' });
		const action = ask();
		actions.receive(action);
		expect(changes).toEqual([]);

		await actions.confirm(action);

		expect(request).toHaveBeenCalledWith(`/v1/assistant/actions/${action.id}/confirm`, {
			method: 'POST'
		});
		expect(actions.resolutions[action.id]).toEqual({ status: 'confirmed', message: 'Deleted.' });
		expect(changes).toEqual([{ kind: 'space', id: space, change: 'deleted' }]);
	});

	it('reloads nothing when the server did not carry the change out', async () => {
		for (const status of ['failed', 'expired', 'alreadyResolved', 'somethingNew']) {
			const { actions, changes } = store({ status, message: 'No.' });
			const action = ask();
			actions.receive(action);

			await actions.confirm(action);

			expect(changes).toEqual([]);
			expect(actions.resolutions[action.id]?.status).toBe(status);
		}
	});

	it('cancels through the cancel route and reloads nothing', async () => {
		const { actions, request, changes } = store({ status: 'cancelled', message: 'Cancelled.' });
		const action = ask();
		actions.receive(action);

		await actions.cancel(action);

		expect(request).toHaveBeenCalledWith(`/v1/assistant/actions/${action.id}/cancel`, {
			method: 'POST'
		});
		expect(changes).toEqual([]);
	});

	it('keeps a card answerable after a failed request', async () => {
		const { actions, request, changes } = store(new Error('offline'));
		const action = ask();
		actions.receive(action);

		await actions.confirm(action);

		expect(actions.resolutions[action.id]).toBeUndefined();
		expect(actions.errors[action.id]).toBeTruthy();
		expect(actions.busy[action.id]).toBe(false);
		expect(changes).toEqual([]);

		await actions.confirm(action);
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('does not send a second answer for a card already answered', async () => {
		const { actions, request } = store();
		const action = ask();
		actions.receive(action);

		await actions.confirm(action);
		await actions.cancel(action);

		expect(request).toHaveBeenCalledOnce();
	});

	it('drops an answer that arrives after the turn was cleared', async () => {
		let release: (r: AssistantResolution) => void = () => {};
		const changes: AssistantResource[] = [];
		const actions = new AssistantActions(
			() =>
				({
					request: () =>
						new Promise<AssistantResolution>((resolve) => {
							release = resolve;
						})
				}) as never,
			(resource) => changes.push(resource)
		);
		const action = ask();
		actions.receive(action);
		const pending = actions.confirm(action);

		actions.clear();
		release({ status: 'confirmed', message: 'Deleted.' });
		await pending;

		expect(actions.actions).toEqual([]);
		expect(actions.resolutions).toEqual({});
		expect(changes).toEqual([]);
	});

	it('draws nothing for kinds the web app has no card for', () => {
		const { actions, changes } = store();

		actions.receive(done({ kind: 'needsPermission', resource: null }));
		actions.receive(done({ kind: 'somethingNew' }));

		expect(actions.actions).toEqual([]);
		expect(changes).toEqual([]);
	});

	it('opens the page a turn asked for once, and not over a waiting card', () => {
		const { actions } = store();
		const open: AssistantAction = {
			id: crypto.randomUUID(),
			kind: 'openScreen',
			summary: 'Opening Health',
			screen: 'space',
			spaceID: space
		};

		actions.receive(open);
		expect(actions.actions).toEqual([]);
		expect(actions.takePath()).toBe(`spaces/${space}`);
		expect(actions.takePath()).toBeNull();

		actions.receive(ask());
		actions.receive({ ...open, id: crypto.randomUUID() });
		expect(actions.takePath()).toBeNull();
	});
});

describe('assistantScreenPath', () => {
	const open = (screen: string, spaceID?: string): AssistantAction => ({
		id: 'a',
		kind: 'openScreen',
		summary: 's',
		screen,
		spaceID
	});

	it('maps the screens the web app has', () => {
		expect(assistantScreenPath(open('space', space))).toBe(`spaces/${space}`);
		expect(assistantScreenPath(open('space'))).toBe('spaces');
		expect(assistantScreenPath(open('spaces'))).toBe('spaces');
		expect(assistantScreenPath(open('settings'))).toBe('settings');
		// Not listed in Settings, so the overview would be a dead end.
		expect(assistantScreenPath(open('dataAccess'))).toBe('settings/data-access');
	});

	it('goes nowhere for a screen it does not know, or an action that opens nothing', () => {
		expect(assistantScreenPath(open('holodeck'))).toBeNull();
		expect(assistantScreenPath(done())).toBeNull();
	});
});

describe('parseAssistantAction', () => {
	it('takes a well-formed payload and refuses the rest', () => {
		const action = done();
		expect(parseAssistantAction(action)).toEqual(action);
		expect(parseAssistantAction(null)).toBeNull();
		expect(parseAssistantAction('done')).toBeNull();
		expect(parseAssistantAction({ id: 'x', kind: 'done' })).toBeNull();
		expect(parseAssistantAction({ kind: 'done', summary: 's' })).toBeNull();
	});
});
