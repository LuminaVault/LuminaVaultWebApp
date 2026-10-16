/**
 * The composer's whole job is deciding what you meant and not losing it.
 *
 * The cases below are the ones where a mistake is silent: a pasted link saved
 * as a note (or worse, a sentence about a link saved as a bare bookmark, losing
 * the sentence), Enter inserting a newline instead of saving, and text
 * disappearing from the box when a save fails.
 *
 * `#lib/capture/capture`'s network functions are mocked — which endpoint each
 * kind goes to is `capture.ts`'s concern and is covered by its own tests, plus
 * `home-capture.e2e.ts` end to end. `detectSoleUrl` is deliberately *not*
 * mocked: the routing decision is what this component is for.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import HomeComposer from './HomeComposer.svelte';

vi.hoisted(() => {
	(globalThis as { __sveltekit_dev?: { env: Record<string, string> } }).__sveltekit_dev = {
		env: {}
	};
});

const { captureNote, captureSafariLink, captureFile } = vi.hoisted(() => ({
	captureNote: vi.fn(),
	captureSafariLink: vi.fn(),
	captureFile: vi.fn()
}));

vi.mock('#lib/capture/capture.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/capture/capture.js')>();
	return { ...actual, captureNote, captureSafariLink, captureFile };
});

// The "Connects to N" toast is `announce.ts`'s concern and has its own tests;
// here it is enough that the composer hands it the right memory.
const { announceSave } = vi.hoisted(() => ({ announceSave: vi.fn() }));
vi.mock('#lib/capture/announce.js', () => ({ announceSave }));

const { toastError, toastSuccess } = vi.hoisted(() => ({
	toastError: vi.fn(),
	toastSuccess: vi.fn()
}));
vi.mock('svelte-sonner', () => ({
	toast: { error: toastError, success: toastSuccess, message: vi.fn() }
}));

afterEach(() => {
	captureNote.mockReset();
	captureSafariLink.mockReset();
	captureFile.mockReset();
	toastError.mockReset();
	toastSuccess.mockReset();
	announceSave.mockReset();
});

function composer(props: Record<string, unknown> = {}) {
	const screen = render(HomeComposer, props);
	return {
		screen,
		field: screen.getByRole('textbox'),
		save: screen.getByRole('button', { name: 'Save' })
	};
}

describe('what the composer decides to save', () => {
	it('saves a typed thought as a note', async () => {
		captureNote.mockResolvedValue({ path: 'inbox/note.md' });
		const onSaved = vi.fn();
		const { field, save } = composer({ onSaved });

		await field.fill('Dentist moved to Thursday');
		await save.click();

		expect(captureNote).toHaveBeenCalledWith('Dentist moved to Thursday', null);
		expect(captureSafariLink).not.toHaveBeenCalled();
		expect(onSaved).toHaveBeenCalledWith(
			expect.objectContaining({ kind: 'note', path: 'inbox/note.md', enriching: false })
		);
	});

	it('saves a pasted link as a link', async () => {
		captureSafariLink.mockResolvedValue({ path: 'inbox/2026-x-example-com-ab12.md' });
		const onSaved = vi.fn();
		const { field, save } = composer({ onSaved });

		await field.fill('https://example.com/post');
		await save.click();

		expect(captureSafariLink).toHaveBeenCalledWith('https://example.com/post', null, null);
		expect(captureNote).not.toHaveBeenCalled();
		// A link is a placeholder on the server until enrichment rewrites it.
		expect(onSaved).toHaveBeenCalledWith(
			expect.objectContaining({ kind: 'link', title: 'example.com', enriching: true })
		);
	});

	it('keeps a sentence about a link as a note, sentence intact', async () => {
		captureNote.mockResolvedValue({ path: 'inbox/note.md' });
		const { field, save } = composer();

		await field.fill('read this https://example.com later');
		await save.click();

		expect(captureNote).toHaveBeenCalledWith('read this https://example.com later', null);
		expect(captureSafariLink).not.toHaveBeenCalled();
	});
});

describe('the link chip', () => {
	it('appears only once the field holds nothing but a link', async () => {
		const { screen, field } = composer();

		await field.fill('just a thought');
		await expect.element(screen.getByText('Saved as a link')).not.toBeInTheDocument();

		await field.fill('https://www.example.com/post');
		await expect.element(screen.getByText('Saved as a link')).toBeInTheDocument();
		// The page has not been fetched, so the host is all we can honestly show.
		await expect.element(screen.getByText('example.com')).toBeInTheDocument();
	});
});

describe('submitting', () => {
	it('disables save with nothing to save', async () => {
		const { field, save } = composer();

		await expect.element(save).toBeDisabled();

		await field.fill('   ');
		await expect.element(save).toBeDisabled();

		await field.fill('something');
		await expect.element(save).toBeEnabled();
	});

	it('saves on Enter and newlines on Shift+Enter', async () => {
		captureNote.mockResolvedValue({ path: 'inbox/note.md' });
		const { field } = composer();

		await field.fill('first line');
		// Shift+Enter must not save — it is how you write a second line.
		await field
			.element()
			.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
		expect(captureNote).not.toHaveBeenCalled();

		await field
			.element()
			.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(captureNote).toHaveBeenCalledOnce();
	});

	it('does not save mid-composition, so IME input is not cut off', async () => {
		// Enter while composing commits the candidate; it must not also submit.
		const { field } = composer();
		await field.fill('日本');

		await field
			.element()
			.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
			);

		expect(captureNote).not.toHaveBeenCalled();
	});
});

describe('when a save fails', () => {
	it('keeps the text in the box and says so', async () => {
		captureNote.mockRejectedValue(new Error('Network is down.'));
		const { field, save } = composer();

		await field.fill('a thought worth keeping');
		await save.click();

		expect(toastError).toHaveBeenCalledWith('Network is down.');
		// Losing what someone just typed is worse than making them press again.
		await expect.element(field).toHaveValue('a thought worth keeping');
	});

	it('clears the box only on success', async () => {
		captureNote.mockResolvedValue({ path: 'inbox/note.md' });
		const { field, save } = composer();

		await field.fill('saved fine');
		await save.click();

		await expect.element(field).toHaveValue('');
	});
});

describe('what a save connects to', () => {
	it("hands the note's memory to the save announcement", async () => {
		captureNote.mockResolvedValue({ path: 'inbox/note.md', memoryId: 'mem-1' });
		const onSaved = vi.fn();
		const { field, save } = composer({ onSaved });

		await field.fill('Dentist moved to Thursday');
		await save.click();

		expect(announceSave).toHaveBeenCalledWith('Saved to your vault.', 'mem-1');
		expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ memoryId: 'mem-1' }));
	});

	it('announces a plain save when the server wrote no memory', async () => {
		captureNote.mockResolvedValue({ path: 'inbox/note.md' });
		const { field, save } = composer();

		await field.fill('A thought');
		await save.click();

		expect(announceSave).toHaveBeenCalledWith('Saved to your vault.', undefined);
	});
});
