/**
 * Account deletion is irreversible and wipes the vault. The only thing
 * standing between a misclick and that is the typed confirmation, so the
 * guard is tested rather than trusted to the markup's `disabled` attribute.
 */

import { describe, expect, it } from 'vitest';
import { DELETE_CONFIRMATION_PHRASE, confirmationMatches } from './account.svelte';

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
