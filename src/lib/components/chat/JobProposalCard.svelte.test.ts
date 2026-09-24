import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import JobProposalCard from './JobProposalCard.svelte';

const proposal = {
	isJob: true,
	title: 'Dry spell alert',
	cron: '0 7 * * *',
	scheduleHuman: 'Every day at 7:00 AM',
	spec: 'Check the weather each morning; alert when there are 5 consecutive dry days.'
};

describe('JobProposalCard', () => {
	it('shows the contract card: caption, title, schedule in words, spec', async () => {
		const screen = render(JobProposalCard, {
			proposal,
			onConfirm: () => {},
			onDismiss: () => {}
		});
		await expect.element(screen.getByText('Standing task')).toBeVisible();
		await expect.element(screen.getByRole('heading', { name: 'Dry spell alert' })).toBeVisible();
		await expect.element(screen.getByText('Every day at 7:00')).toBeVisible();
		await expect.element(screen.getByText(proposal.spec)).toBeVisible();
	});

	it('routes Confirm and Not now', async () => {
		const onConfirm = vi.fn();
		const onDismiss = vi.fn();
		const screen = render(JobProposalCard, { proposal, onConfirm, onDismiss });

		await screen.getByRole('button', { name: 'Confirm' }).click();
		expect(onConfirm).toHaveBeenCalledOnce();

		await screen.getByRole('button', { name: 'Not now' }).click();
		expect(onDismiss).toHaveBeenCalledOnce();
	});

	it('locks both buttons while creating, and shows a failure', async () => {
		const screen = render(JobProposalCard, {
			proposal,
			busy: true,
			error: 'The scheduler is down.',
			onConfirm: () => {},
			onDismiss: () => {}
		});
		await expect.element(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Not now' })).toBeDisabled();
		await expect.element(screen.getByRole('alert')).toHaveTextContent('The scheduler is down.');
	});

	it('falls back to the server’s wording for a cron it cannot read', async () => {
		const screen = render(JobProposalCard, {
			proposal: { ...proposal, cron: '0 7 * 1 *', scheduleHuman: 'Every January morning' },
			onConfirm: () => {},
			onDismiss: () => {}
		});
		await expect.element(screen.getByText('Every January morning')).toBeVisible();
	});
});
