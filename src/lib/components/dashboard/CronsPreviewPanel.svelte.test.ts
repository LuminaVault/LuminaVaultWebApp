import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { HermesMirroredJobsResponse } from '#lib/api/hermes-mirror.js';
import CronsPreviewPanel from './CronsPreviewPanel.svelte';

const mirror: HermesMirroredJobsResponse = {
	source: 'live',
	jobs: [
		{ hermesJobID: 'hj-1', name: 'Nightly compile', schedule: '0 3 * * *', paused: false },
		{ hermesJobID: 'hj-2', name: 'Weekly review', schedule: '0 9 * * 1', paused: true }
	]
};

describe('CronsPreviewPanel', () => {
	it('prefers the live mirror over the home summary', async () => {
		const screen = render(CronsPreviewPanel, {
			mirror,
			jobs: [{ id: 's1', name: 'From the summary', schedule: '* * * * *' }]
		});
		await expect.element(screen.getByText('Nightly compile')).toBeInTheDocument();
		await expect.element(screen.getByText(/0 9 \* \* 1\s+· paused/)).toBeInTheDocument();
		expect(screen.container.textContent).not.toContain('From the summary');
		expect(screen.container.querySelector('[data-testid="crons-snapshot-badge"]')).toBeNull();
	});

	it('marks a snapshot, the last copy kept when Hermes did not answer', async () => {
		const screen = render(CronsPreviewPanel, { mirror: { ...mirror, source: 'snapshot' } });
		await expect.element(screen.getByTestId('crons-snapshot-badge')).toBeInTheDocument();
		await expect.element(screen.getByText(/Hermes did not answer/)).toBeInTheDocument();
	});
});
