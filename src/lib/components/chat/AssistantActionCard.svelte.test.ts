import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import AssistantActionCard from './AssistantActionCard.svelte';
import { AssistantActions, type AssistantAction } from '#lib/chat/assistant-actions.svelte.js';

function store(answer = { status: 'confirmed', message: 'Deleted the space Recipes.' }) {
	const request = vi.fn(async () => answer);
	return { actions: new AssistantActions(() => ({ request }) as never), request };
}

const chip: AssistantAction = {
	id: 'chip-1',
	kind: 'done',
	summary: 'Created the space Health',
	resource: { kind: 'space', id: 's1', change: 'created' }
};

const card: AssistantAction = {
	id: 'card-1',
	kind: 'needsConfirm',
	summary: 'Delete the space Recipes?',
	resource: { kind: 'space', id: 's2', change: 'deleted' }
};

describe('AssistantActionCard', () => {
	it('renders nothing for a turn with no actions', async () => {
		const { actions } = store();
		const screen = render(AssistantActionCard, { store: actions });
		await expect.element(screen.getByTestId('assistant-chips')).not.toBeInTheDocument();
		await expect.element(screen.getByTestId('assistant-confirm-card')).not.toBeInTheDocument();
	});

	it('shows a chip for a change that was made', async () => {
		const { actions } = store();
		actions.receive(chip);
		const screen = render(AssistantActionCard, { store: actions });
		await expect.element(screen.getByText('Created the space Health')).toBeVisible();
	});

	it('asks before a delete, then shows the server answer in place of the buttons', async () => {
		const { actions, request } = store();
		actions.receive(card);
		const screen = render(AssistantActionCard, { store: actions });

		await expect.element(screen.getByText('Delete the space Recipes?')).toBeVisible();
		await screen.getByRole('button', { name: 'Delete' }).click();

		expect(request).toHaveBeenCalledWith('/v1/assistant/actions/card-1/confirm', {
			method: 'POST'
		});
		await expect.element(screen.getByText('Deleted the space Recipes.')).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
	});

	it('labels a change that removes nothing "Confirm"', async () => {
		const { actions } = store();
		actions.receive({
			...card,
			summary: 'Change this memory?',
			resource: { kind: 'memory', id: 'm1', change: 'updated' }
		});
		const screen = render(AssistantActionCard, { store: actions });
		await expect.element(screen.getByRole('button', { name: 'Confirm' })).toBeVisible();
	});

	it('locks the buttons while the reply is still arriving', async () => {
		const { actions } = store();
		actions.receive(card);
		const screen = render(AssistantActionCard, { store: actions, streaming: true });
		await expect.element(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
	});
});
