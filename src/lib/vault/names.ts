/**
 * The server's rule for one segment of a vault path (Go `SanitizePath`):
 * letters, marks and numbers of any script, ".", "_", "-" and the space
 * (U+0020), with no space at either end. Anything else is a 400 there, not a
 * rewrite, so a name the user typed is made legal here first.
 *
 * - Unicode NFC, the form the server stores: `café` typed with a combining
 *   accent and `café` precomposed are the same name.
 * - Any whitespace (a tab, a no-break space, a line break) is one space.
 * - Other characters become "-", or a space when they sat next to one
 *   (`Plans 🚀 2027` → `Plans 2027`, `a/b` → `a-b`).
 * - No space, "-" or "." at either end: no hidden file, no empty name.
 *
 * Returns "" when nothing legal is left.
 */
export function vaultNameStem(raw: string): string {
	return raw
		.normalize('NFC')
		.replace(/\s*[^\p{L}\p{M}\p{N}._\s-]+\s*/gu, (run) => (/\s/.test(run) ? ' ' : '-'))
		.replace(/\s+/g, ' ')
		.replace(/-{2,}/g, '-')
		.replace(/^[-. ]+|[-. ]+$/g, '');
}
