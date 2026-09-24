import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { RequestOptions } from '#lib/api/client.js';
import LocationRow from './LocationRow.svelte';

const { toastError, toastSuccess } = vi.hoisted(() => ({
	toastError: vi.fn(),
	toastSuccess: vi.fn()
}));
vi.mock('svelte-sonner', () => ({ toast: { error: toastError, success: toastSuccess } }));

function api(get: unknown, remove: unknown = undefined) {
	const calls: { path: string; options?: RequestOptions }[] = [];
	return {
		calls,
		async request<T>(path: string, options?: RequestOptions): Promise<T> {
			calls.push({ path, options });
			const value = options?.method === 'DELETE' ? remove : get;
			if (value instanceof Error) throw value;
			return value as T;
		}
	};
}

const now = () => new Date('2026-09-23T12:00:00Z');
const kept = {
	cached: true,
	place: 'Lisbon, Portugal',
	latitude: 38.72,
	longitude: -9.14,
	capturedAt: '2026-09-23T09:00:00Z'
};

afterEach(() => {
	toastError.mockReset();
	toastSuccess.mockReset();
});

describe('LocationRow', () => {
	it('shows the kept place and when it was captured', async () => {
		const screen = render(LocationRow, { api: api(kept), now });
		await expect.element(screen.getByText('Lisbon, Portugal')).toBeVisible();
		await expect.element(screen.getByText('Captured 3 hours ago')).toBeVisible();
		await expect.element(screen.getByText(/never a history/)).toBeVisible();
	});

	it('forgets it', async () => {
		const fake = api(kept);
		const screen = render(LocationRow, { api: fake, now });
		await screen.getByRole('button', { name: 'Forget location' }).click();

		await expect.element(screen.getByText('No location kept.')).toBeVisible();
		expect(fake.calls.at(-1)).toEqual({ path: '/v1/me/location', options: { method: 'DELETE' } });
		expect(toastSuccess).toHaveBeenCalledWith('Location forgotten.');
		await expect
			.element(screen.getByRole('button', { name: 'Forget location' }))
			.not.toBeInTheDocument();
	});

	it('keeps the place when forgetting fails', async () => {
		const screen = render(LocationRow, { api: api(kept, new Error('Network unavailable.')), now });
		await screen.getByRole('button', { name: 'Forget location' }).click();

		await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith('Network unavailable.'));
		await expect.element(screen.getByText('Lisbon, Portugal')).toBeVisible();
	});

	it('says so when nothing is kept', async () => {
		const screen = render(LocationRow, { api: api({ cached: false }), now });
		await expect.element(screen.getByText('No location kept.')).toBeVisible();
		await expect.element(screen.getByRole('button')).not.toBeInTheDocument();
	});
});
