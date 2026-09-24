import { describe, expect, it } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import {
	confirmEmailErrorMessage,
	normalizeUsername,
	registerErrorMessage,
	resetPasswordErrorMessage,
	retryAfterSuffix,
	sendCodeErrorMessage,
	validateCode,
	validateEmail,
	validatePassword,
	validatePasswordConfirmation,
	validateUsername
} from './forms';

function httpError(statusCode: number, message: string) {
	return APIError.httpError(statusCode, new TextEncoder().encode(JSON.stringify({ message })));
}

describe('validateUsername', () => {
	it('mirrors the server pattern: lowercase, digits, hyphens, 3–31 chars', () => {
		expect(validateUsername('ada')).toBeNull();
		expect(validateUsername('ada-lovelace-1815')).toBeNull();
		expect(validateUsername('  Ada  ')).toBeNull(); // normalised before checking
		expect(validateUsername('a'.repeat(31))).toBeNull();
	});

	it('names the problem instead of restating the rule', () => {
		expect(validateUsername('')).toBe('Choose a username.');
		expect(validateUsername('ab')).toMatch(/at least 3/);
		expect(validateUsername('a'.repeat(32))).toMatch(/at most 31/);
		expect(validateUsername('ada_lovelace')).toMatch(/hyphen instead of an underscore/);
		expect(validateUsername('-ada')).toMatch(/starting with a letter or number/);
		expect(validateUsername('ada.lovelace')).toMatch(/lowercase letters, numbers and hyphens/);
	});

	it('rejects the reserved names the server rejects', () => {
		for (const name of [
			'admin',
			'root',
			'hermes',
			'system',
			'support',
			'api',
			'www',
			'luminavault'
		]) {
			expect(validateUsername(name)).toMatch(/reserved/);
		}
		expect(validateUsername('Admin')).toMatch(/reserved/);
	});
});

describe('normalizeUsername', () => {
	it('trims and lowercases like UsernamePolicy.normalize', () => {
		expect(normalizeUsername('  Ada-L  ')).toBe('ada-l');
	});
});

describe('validatePassword / confirmation', () => {
	it('enforces the 12-character server minimum', () => {
		expect(validatePassword('')).toBe('Choose a password.');
		expect(validatePassword('short')).toMatch(/at least 12/);
		expect(validatePassword('twelve-chars')).toBeNull();
	});

	it('requires the confirmation to match', () => {
		expect(validatePasswordConfirmation('twelve-chars', '')).toBe('Repeat your password.');
		expect(validatePasswordConfirmation('twelve-chars', 'twelve-chars!')).toMatch(/do not match/);
		expect(validatePasswordConfirmation('twelve-chars', 'twelve-chars')).toBeNull();
	});
});

describe('validateEmail / validateCode', () => {
	it('accepts plausible addresses and rejects blanks', () => {
		expect(validateEmail('')).toBe('Enter your email address.');
		expect(validateEmail('not-an-email')).toBe('Enter a valid email address.');
		expect(validateEmail(' ada@example.com ')).toBeNull();
	});

	it('requires a code', () => {
		expect(validateCode('   ')).toMatch(/Enter the code/);
		expect(validateCode('123456')).toBeNull();
	});
});

describe('retryAfterSuffix', () => {
	it('renders seconds and rounds minutes up', () => {
		expect(retryAfterSuffix(null)).toBe('');
		expect(retryAfterSuffix(0)).toBe('');
		expect(retryAfterSuffix(1)).toBe(' Try again in 1 second.');
		expect(retryAfterSuffix(30)).toBe(' Try again in 30 seconds.');
		expect(retryAfterSuffix(61)).toBe(' Try again in about 2 minutes.');
		expect(retryAfterSuffix(60)).toBe(' Try again in about 1 minute.');
	});
});

describe('registerErrorMessage', () => {
	it('tells duplicate email and duplicate username apart on 409', () => {
		expect(registerErrorMessage(httpError(409, 'email already registered'))).toMatch(
			/email already exists/
		);
		expect(registerErrorMessage(httpError(409, 'username already taken'))).toBe(
			'That username is already taken.'
		);
	});

	it('maps the server validation 400/422 to the field rule', () => {
		expect(
			registerErrorMessage(httpError(400, 'username must be 3-31 chars, lowercase a-z/0-9/-'))
		).toMatch(/3–31 lowercase/);
		expect(registerErrorMessage(httpError(422, 'password too short (min 12)'))).toMatch(
			/at least 12/
		);
		expect(registerErrorMessage(httpError(400, 'bad request'))).toMatch(/Check the details/);
	});

	it('explains 429 and includes Retry-After when the server sent one', () => {
		expect(registerErrorMessage(APIError.rateLimited(45))).toBe(
			'Too many sign-up attempts from this network. Try again in 45 seconds.'
		);
		expect(registerErrorMessage(APIError.rateLimited(null))).toBe(
			'Too many sign-up attempts from this network.'
		);
	});

	it('falls back sensibly for 5xx, network and non-API errors', () => {
		expect(registerErrorMessage(httpError(503, ''))).toMatch(/having trouble/);
		expect(registerErrorMessage(APIError.networkFailure(new Error('offline')))).toMatch(
			/Could not reach/
		);
		expect(registerErrorMessage(new Error('boom'))).toBe('boom');
		expect(registerErrorMessage('???')).toBe('Something went wrong.');
	});
});

describe('resetPasswordErrorMessage / confirmEmailErrorMessage / sendCodeErrorMessage', () => {
	it('reads 401 as a wrong or expired code', () => {
		expect(resetPasswordErrorMessage(APIError.unauthorized())).toMatch(/wrong or has expired/);
		expect(confirmEmailErrorMessage(APIError.unauthorized())).toMatch(/wrong or has expired/);
	});

	it('reads 429 as the lockout', () => {
		expect(resetPasswordErrorMessage(APIError.rateLimited(600))).toMatch(
			/paused for a while. Try again in about 10 minutes./
		);
		expect(confirmEmailErrorMessage(APIError.rateLimited(null))).toMatch(/paused/);
	});

	it('explains a short new password on reset', () => {
		expect(resetPasswordErrorMessage(httpError(400, 'password too short (min 12)'))).toMatch(
			/at least 12/
		);
	});

	it('treats a rate-limited resend as "already sent"', () => {
		expect(sendCodeErrorMessage(APIError.rateLimited(null))).toBe(
			'A code was sent recently. Check your inbox before requesting another.'
		);
		expect(sendCodeErrorMessage(APIError.rateLimited(20))).toBe(
			'A code was sent recently. Try again in 20 seconds.'
		);
		expect(sendCodeErrorMessage(httpError(500, ''))).toMatch(/having trouble/);
	});
});
