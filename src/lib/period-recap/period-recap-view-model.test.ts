import { beforeEach, describe, expect, it, vi } from 'vitest';
import { periodRecap } from './fixtures';

const request = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request } } }));

const { PeriodRecapViewModel } = await import('./period-recap-view-model.svelte');

const pending = {
	...periodRecap,
	themes: { status: 'pending', themes: [], fallbackSentence: 'A month of zebrafish.' }
};

describe('PeriodRecapViewModel', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('asks for the chosen period', async () => {
		request.mockResolvedValue(periodRecap);
		const vm = new PeriodRecapViewModel(async () => {});
		await vm.load({ period: 'month', year: 2026, month: 3 });
		expect(request).toHaveBeenCalledWith('/v1/me/recap/period?period=month&year=2026&month=3');
		expect(vm.recap?.year).toBe(2026);
		expect(vm.loading).toBe(false);
	});

	it('asks once more for a pending themes card and replaces only the themes', async () => {
		request.mockResolvedValueOnce(pending).mockResolvedValueOnce(periodRecap);
		let release!: () => void;
		const vm = new PeriodRecapViewModel(
			() =>
				new Promise<void>((r) => {
					release = r;
				})
		);
		await vm.load({ period: 'month', year: 2026, month: 3 });
		expect(vm.recap?.themes?.status).toBe('pending');
		release();
		await vi.waitFor(() => expect(vm.recap?.themes?.status).toBe('ready'));
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('drops a late answer for a period no longer chosen', async () => {
		let answerFirst!: (value: unknown) => void;
		request
			.mockImplementationOnce(
				() =>
					new Promise((r) => {
						answerFirst = r;
					})
			)
			.mockResolvedValueOnce({ ...periodRecap, year: 2025 });
		const vm = new PeriodRecapViewModel(async () => {});
		const first = vm.load({ period: 'year', year: 2026 });
		await vm.load({ period: 'year', year: 2025 });
		answerFirst({ ...periodRecap, year: 2026 });
		await first;
		expect(vm.recap?.year).toBe(2025);
	});

	it('says when it could not load', async () => {
		request.mockImplementation(async () => {
			throw new Error('offline');
		});
		const vm = new PeriodRecapViewModel(async () => {});
		await vm.load({ period: 'year', year: 2026 });
		expect(vm.error).toBe('offline');
		expect(vm.recap).toBeNull();
	});
});
