import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { session } from '#lib/stores/session.svelte.js';

/**
 * The phrase a user has to type before the delete button arms. Deliberately
 * not "DELETE" — this wipes the vault, not a row, and the word should be one
 * you cannot produce by mashing a key you already had under your finger.
 */
export const DELETE_CONFIRMATION_PHRASE = 'DELETE MY ACCOUNT';

export function confirmationMatches(value: string): boolean {
	return value.trim().toUpperCase() === DELETE_CONFIRMATION_PHRASE;
}

export function createAccountViewModel() {
	let confirmation = $state('');
	let password = $state('');
	let isDeleting = $state(false);
	let error = $state<string | null>(null);

	return {
		get confirmation() {
			return confirmation;
		},
		set confirmation(value: string) {
			confirmation = value;
		},
		get password() {
			return password;
		},
		set password(value: string) {
			password = value;
		},
		get isDeleting() {
			return isDeleting;
		},
		get error() {
			return error;
		},
		get canDelete() {
			return confirmationMatches(confirmation) && !isDeleting;
		},
		async deleteAccount(): Promise<void> {
			// Guarded independently of the button's `disabled` attribute, which is
			// trivially removable in devtools — this is the actual gate.
			if (!confirmationMatches(confirmation)) return;
			isDeleting = true;
			error = null;
			try {
				// `password` is optional in the contract — OAuth-only accounts have
				// none — so an empty box sends no field rather than an empty string.
				await session.api.request<void>('/v1/account', {
					method: 'DELETE',
					body: password ? { password } : {}
				});
				// The account is gone; the tokens are worthless. Clear locally
				// rather than calling /logout against a user that no longer exists.
				// (Known gap, deferred: if the 204 itself is lost after the server
				// has already deleted the account, this line never runs and the
				// user stays signed in against an account that no longer exists.)
				session.clearLocalSession();
				await goto(resolve('/'));
			} catch (cause) {
				error = session.formatError(cause);
			} finally {
				isDeleting = false;
			}
		}
	};
}
