/**
 * Account deletion is irreversible and wipes the vault. The only thing
 * standing between a misclick and that is the typed confirmation, so the
 * guard is tested rather than trusted to the markup's `disabled` attribute.
 *
 * The block below covers `deleteAccount()` itself — the request, the
 * ordering of side effects around it, and both the success and failure
 * paths — none of which `confirmationMatches` alone exercises. Everything
 * here runs in the node project (no DOM needed): `#lib/stores/session.svelte.js`
 * and `$app/navigation` are mocked so the assertions are on real call
 * arguments and call order, not on network or routing behaviour.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from '$app/paths';

const { request, clearLocalSession, formatError } = vi.hoisted(() => ({
	request: vi.fn(),
	clearLocalSession: vi.fn(),
	formatError: vi.fn((cause: unknown) =>
		cause instanceof Error ? cause.message : 'Something went wrong.'
	)
}));

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: {
		api: { request },
		clearLocalSession,
		formatError
	}
}));

const { goto } = vi.hoisted(() => ({ goto: vi.fn() }));
vi.mock('$app/navigation', () => ({ goto }));
// The real `$app/paths` needs SvelteKit's generated server module, which a
// plain node test does not have. Base path is empty, so identity is exact.
vi.mock('$app/paths', () => ({ resolve: (route: string) => route }));

import {
	DELETE_CONFIRMATION_PHRASE,
	confirmationMatches,
	createAccountViewModel
} from './account.svelte';

/** A promise this test settles by hand, so it can inspect mid-flight state. */
function deferred<T>(): {
	promise: Promise<T>;
	resolve: (value: T) => void;
	reject: (error: Error) => void;
} {
	let resolveFn!: (value: T) => void;
	let rejectFn!: (error: Error) => void;
	const promise = new Promise<T>((res, rej) => {
		resolveFn = res;
		rejectFn = rej;
	});
	return { promise, resolve: resolveFn, reject: rejectFn };
}

describe('confirmationMatches', () => {
	it('accepts the exact phrase', () => {
		expect(confirmationMatches(DELETE_CONFIRMATION_PHRASE)).toBe(true);
	});

	it('tolerates surrounding whitespace from a paste', () => {
		expect(confirmationMatches(`  ${DELETE_CONFIRMATION_PHRASE}  `)).toBe(true);
	});

	it('is case-insensitive', () => {
		expect(confirmationMatches(DELETE_CONFIRMATION_PHRASE.toLowerCase())).toBe(true);
	});

	it('rejects an empty box', () => {
		expect(confirmationMatches('')).toBe(false);
		expect(confirmationMatches('   ')).toBe(false);
	});

	it('rejects anything else, including a near miss', () => {
		expect(confirmationMatches('DELETE')).toBe(false);
		expect(confirmationMatches(`${DELETE_CONFIRMATION_PHRASE}!`)).toBe(false);
	});
});

describe('createAccountViewModel().deleteAccount', () => {
	beforeEach(() => {
		request.mockClear();
		clearLocalSession.mockClear();
		goto.mockClear();
		formatError.mockClear();
	});

	it('issues no request when the confirmation does not match — the view model, not just the button, refuses', async () => {
		const vm = createAccountViewModel();
		vm.confirmation = 'not the phrase';

		await vm.deleteAccount();

		expect(request).not.toHaveBeenCalled();
		expect(clearLocalSession).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
		expect(vm.isDeleting).toBe(false);
	});

	it('sends no password field when the box is empty, not an empty string', async () => {
		request.mockResolvedValueOnce(undefined);

		const vm = createAccountViewModel();
		vm.confirmation = DELETE_CONFIRMATION_PHRASE;
		await vm.deleteAccount();

		expect(request).toHaveBeenCalledWith('/v1/account', { method: 'DELETE', body: {} });
	});

	it('sends the password when one is entered', async () => {
		request.mockResolvedValueOnce(undefined);

		const vm = createAccountViewModel();
		vm.confirmation = DELETE_CONFIRMATION_PHRASE;
		vm.password = 'hunter2';
		await vm.deleteAccount();

		expect(request).toHaveBeenCalledWith('/v1/account', {
			method: 'DELETE',
			body: { password: 'hunter2' }
		});
	});

	it('does not clear the local session or navigate until the request resolves, and does both once it does', async () => {
		const gate = deferred<void>();
		request.mockReturnValueOnce(gate.promise);

		const vm = createAccountViewModel();
		vm.confirmation = DELETE_CONFIRMATION_PHRASE;
		const call = vm.deleteAccount();

		// The request is still in flight: clearing the local session here would
		// sign the user out of an account that, for all this code knows, still
		// exists on the server (the request could still fail).
		expect(clearLocalSession).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
		expect(vm.isDeleting).toBe(true);

		gate.resolve();
		await call;

		expect(clearLocalSession).toHaveBeenCalledTimes(1);
		expect(goto).toHaveBeenCalledWith(resolve('/'));
		expect(vm.isDeleting).toBe(false);
		expect(vm.error).toBeNull();
	});

	it('on failure: records the formatted error, resets isDeleting, and never signs the user out', async () => {
		const failure = new Error('network down');
		request.mockRejectedValueOnce(failure);

		const vm = createAccountViewModel();
		vm.confirmation = DELETE_CONFIRMATION_PHRASE;
		await vm.deleteAccount();

		expect(formatError).toHaveBeenCalledWith(failure);
		expect(vm.error).toBe('network down');
		expect(vm.isDeleting).toBe(false);
		// A failed delete must not sign the user out of an account that, per the
		// server, still exists.
		expect(clearLocalSession).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
	});
});
