import { afterEach, describe, expect, it, vi } from 'vitest';

/** What `toast.success` is given beside the title. */
interface ToastOptions {
	description?: string;
	action?: { label: string; onClick: () => void };
}

const { goto, success, relatedCount } = vi.hoisted(() => ({
	goto: vi.fn(),
	success: vi.fn<(title: string, options?: ToastOptions) => void>(),
	relatedCount: vi.fn()
}));

vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => `/${path}` }));
vi.mock('svelte-sonner', () => ({ toast: { success } }));
vi.mock('./capture', () => ({ relatedCount }));

import { announceSave, relatedHref } from './announce';

afterEach(() => {
	goto.mockReset();
	success.mockReset();
	relatedCount.mockReset();
});

describe('announceSave', () => {
	it('says how many memories a save connects to, and opens them', async () => {
		relatedCount.mockResolvedValue(3);

		await announceSave('Saved to your vault.', 'mem-1');

		expect(relatedCount).toHaveBeenCalledWith('mem-1');
		const [title, options] = success.mock.calls[0];
		expect(title).toBe('Saved');
		expect(options?.description).toBe('Saved to your vault.');
		expect(options?.action?.label).toBe('Connects to 3');
		options?.action?.onClick();
		expect(goto).toHaveBeenCalledWith('/memories?memory=mem-1&related=1');
	});

	it('keeps the plain line when nothing is connected', async () => {
		relatedCount.mockResolvedValue(0);
		await announceSave('Saved to your vault.', 'mem-1', 'inbox/a.md');
		expect(success).toHaveBeenCalledWith('Saved to your vault.', { description: 'inbox/a.md' });
	});

	it('does not ask at all without a memory', async () => {
		await announceSave('Saved to your vault.');
		expect(relatedCount).not.toHaveBeenCalled();
		expect(success).toHaveBeenCalledWith('Saved to your vault.', undefined);
	});
});

describe('relatedHref', () => {
	it('escapes the id', () => {
		expect(relatedHref('a/b')).toBe('/memories?memory=a%2Fb&related=1');
	});
});
