/**
 * Client-side rules for the account forms, mirrored from the server so a
 * stranger gets told what is wrong before the round trip, and so the message
 * after the round trip names the actual cause instead of "Server error (409)".
 *
 * Server sources of truth:
 * - `LuminaVaultServer/Sources/App/Auth/UsernamePolicy.swift` — pattern + reserved names
 * - `LuminaVaultServer/Sources/App/Auth/AuthService.swift` — `minPasswordLength = 12`
 * - `LuminaVaultServer/Sources/App/Auth/Errors/AuthError.swift` — status codes + messages
 */

import { isAPIError, type APIError } from '#lib/api/errors.js';
import { parseStructuredAPIError } from '#lib/api/structured-error.js';

export const MIN_PASSWORD_LENGTH = 12;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 31;

/** Lowercase letters, digits and hyphens; must start with a letter or digit. */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9-]{2,30}$/;

export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
	'admin',
	'root',
	'hermes',
	'system',
	'support',
	'api',
	'www',
	'luminavault'
]);

/** What the server does before validating: trim and lowercase. */
export function normalizeUsername(raw: string): string {
	return raw.trim().toLowerCase();
}

export function validateEmail(raw: string): string | null {
	const email = raw.trim();
	if (email.length === 0) return 'Enter your email address.';
	// Deliberately loose: the server and the mailbox decide what is deliverable.
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
	return null;
}

export function validateUsername(raw: string): string | null {
	const username = normalizeUsername(raw);
	if (username.length === 0) return 'Choose a username.';
	if (username.length < USERNAME_MIN_LENGTH) {
		return `Usernames need at least ${USERNAME_MIN_LENGTH} characters.`;
	}
	if (username.length > USERNAME_MAX_LENGTH) {
		return `Usernames can have at most ${USERNAME_MAX_LENGTH} characters.`;
	}
	if (username.includes('_')) {
		return 'Use a hyphen instead of an underscore.';
	}
	if (!USERNAME_PATTERN.test(username)) {
		return 'Use lowercase letters, numbers and hyphens, starting with a letter or number.';
	}
	if (RESERVED_USERNAMES.has(username)) return 'That username is reserved. Pick another.';
	return null;
}

export function validatePassword(password: string): string | null {
	if (password.length === 0) return 'Choose a password.';
	if (password.length < MIN_PASSWORD_LENGTH) {
		return `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`;
	}
	return null;
}

export function validatePasswordConfirmation(
	password: string,
	confirmation: string
): string | null {
	if (confirmation.length === 0) return 'Repeat your password.';
	if (password !== confirmation) return 'The passwords do not match.';
	return null;
}

export function validateCode(raw: string): string | null {
	if (raw.trim().length === 0) return 'Enter the code from your email.';
	return null;
}

/** Seconds → "Try again in about a minute." style suffix, or "" when unknown. */
export function retryAfterSuffix(retryAfter: number | null): string {
	if (retryAfter == null || retryAfter <= 0) return '';
	if (retryAfter < 60) return ` Try again in ${retryAfter} second${retryAfter === 1 ? '' : 's'}.`;
	const minutes = Math.ceil(retryAfter / 60);
	return ` Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

function serverMessage(error: APIError & { kind: 'httpError' }): string {
	return parseStructuredAPIError(error.data)?.message?.toLowerCase() ?? '';
}

/**
 * Turns the API's answer to `POST /v1/auth/register` into one sentence a
 * stranger can act on. The server sends 409 for both duplicates and
 * distinguishes them only in the message text, so the text is inspected.
 */
export function registerErrorMessage(error: unknown): string {
	if (!isAPIError(error)) return genericMessage(error);
	switch (error.kind) {
		case 'rateLimited':
			return `Too many sign-up attempts from this network.${retryAfterSuffix(error.retryAfter)}`;
		case 'httpError': {
			const message = serverMessage(error);
			if (error.statusCode === 409) {
				if (message.includes('username')) return 'That username is already taken.';
				return 'An account with that email already exists. Sign in instead.';
			}
			if (error.statusCode === 400 || error.statusCode === 422) {
				if (message.includes('username')) {
					return 'Usernames are 3–31 lowercase letters, numbers or hyphens.';
				}
				if (message.includes('password')) {
					return `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`;
				}
				return 'Check the details you entered and try again.';
			}
			return fallbackHttpMessage(error.statusCode);
		}
		default:
			return apiFallback(error);
	}
}

/** `POST /v1/auth/reset-password` — 401 covers a wrong or expired code. */
export function resetPasswordErrorMessage(error: unknown): string {
	if (!isAPIError(error)) return genericMessage(error);
	switch (error.kind) {
		case 'unauthorized':
			return 'That code is wrong or has expired. Request a new one below.';
		case 'rateLimited':
			return `Too many attempts. Password reset is paused for a while.${retryAfterSuffix(error.retryAfter)}`;
		case 'httpError':
			if (error.statusCode === 400 || error.statusCode === 422) {
				return `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`;
			}
			return fallbackHttpMessage(error.statusCode);
		default:
			return apiFallback(error);
	}
}

/** `POST /v1/auth/email/confirm` — 401 covers a wrong or expired code. */
export function confirmEmailErrorMessage(error: unknown): string {
	if (!isAPIError(error)) return genericMessage(error);
	switch (error.kind) {
		case 'unauthorized':
			return 'That code is wrong or has expired. Send a new one below.';
		case 'rateLimited':
			return `Too many attempts. Verification is paused for a while.${retryAfterSuffix(error.retryAfter)}`;
		case 'httpError':
			return fallbackHttpMessage(error.statusCode);
		default:
			return apiFallback(error);
	}
}

/** `forgot-password`, `resend-reset`, `email/send-verify` — 204 or 429. */
export function sendCodeErrorMessage(error: unknown): string {
	if (!isAPIError(error)) return genericMessage(error);
	if (error.kind === 'rateLimited') {
		return `A code was sent recently.${retryAfterSuffix(error.retryAfter) || ' Check your inbox before requesting another.'}`;
	}
	if (error.kind === 'httpError') return fallbackHttpMessage(error.statusCode);
	return apiFallback(error);
}

function fallbackHttpMessage(statusCode: number): string {
	if (statusCode >= 500) return 'The server is having trouble. Try again in a moment.';
	return `The server rejected the request (${statusCode}).`;
}

function apiFallback(error: APIError): string {
	if (error.kind === 'networkFailure') {
		return 'Could not reach the server. Check your connection and try again.';
	}
	if (error.kind === 'decodingFailed') return 'Unexpected server response.';
	return 'Something went wrong.';
}

function genericMessage(error: unknown): string {
	return error instanceof Error && error.message ? error.message : 'Something went wrong.';
}
