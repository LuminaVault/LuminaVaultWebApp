import { describe, expect, it } from 'vitest';
import {
	clampName,
	editableName,
	findByPath,
	isVaultSegment,
	renamedPath,
	renameTarget,
	utf8Length,
	vaultNameStem
} from './names';

/** `café` with a combining acute accent, as macOS writes file names. */
const NFD_CAFE = 'café';
const NFC_CAFE = 'café';

describe('vaultNameStem', () => {
	it('keeps letters, marks, numbers, ".", "_", "-" and inner spaces of any script', () => {
		expect(vaultNameStem('My Note')).toBe('My Note');
		expect(vaultNameStem('日本 語')).toBe('日本 語');
		expect(vaultNameStem('v0.1_final-draft')).toBe('v0.1_final-draft');
	});

	it('puts a name in NFC', () => {
		expect(vaultNameStem(NFD_CAFE)).toBe(NFC_CAFE);
	});

	it('turns other characters into "-", or a space beside one', () => {
		expect(vaultNameStem('a/b')).toBe('a-b');
		expect(vaultNameStem('Plans 🚀 2027')).toBe('Plans 2027');
		expect(vaultNameStem('Plan (v2)')).toBe('Plan v2');
		expect(vaultNameStem('a+b')).toBe('a-b');
		expect(vaultNameStem('tab\there too')).toBe('tab here too');
	});

	it('leaves no space, "-" or "." at either end, and "" when nothing is left', () => {
		expect(vaultNameStem('  -.hidden.- ')).toBe('hidden');
		expect(vaultNameStem('🚀')).toBe('');
		expect(vaultNameStem(' ?? ')).toBe('');
	});
});

describe('isVaultSegment', () => {
	it('is what the server takes as it is', () => {
		expect(isVaultSegment('a--b')).toBe(true);
		expect(isVaultSegment('a  b')).toBe(true);
		expect(isVaultSegment('-lead')).toBe(true);
		expect(isVaultSegment('.hidden')).toBe(true);
		expect(isVaultSegment(NFC_CAFE)).toBe(true);
		expect(isVaultSegment(NFD_CAFE)).toBe(true);
	});

	it('refuses spaces at either end, other characters, and a name of only dots and dashes', () => {
		expect(isVaultSegment(' a')).toBe(false);
		expect(isVaultSegment('a ')).toBe(false);
		expect(isVaultSegment('a+b')).toBe(false);
		expect(isVaultSegment('Plan (v2)')).toBe(false);
		expect(isVaultSegment('a\tb')).toBe(false);
		expect(isVaultSegment('.')).toBe(false);
		expect(isVaultSegment('-')).toBe(false);
		expect(isVaultSegment('')).toBe(false);
	});
});

describe('clampName', () => {
	it('returns a short name as it is', () => {
		expect(clampName('Notes -', 50)).toBe('Notes -');
	});

	it('cuts by UTF-8 bytes and by code points, never inside a surrogate pair', () => {
		expect(clampName('日本語日本語', 7)).toBe('日本');
		expect(clampName('abcdef', 100, 3)).toBe('abc');
		// "𝒜" is one code point, two UTF-16 units, four bytes.
		const cut = clampName('a𝒜𝒜𝒜', 4);
		expect(cut).toBe('a');
		// encodeURIComponent throws on a lone surrogate.
		expect(() => encodeURIComponent(cut)).not.toThrow();
		expect(clampName('a𝒜𝒜𝒜', 9)).toBe('a𝒜𝒜');
	});

	it('drops a "-", "." or space a cut leaves at the end', () => {
		expect(clampName('Weekly sync - notes', 13)).toBe('Weekly sync');
		expect(clampName('v1.2.3', 4)).toBe('v1.2');
		expect(clampName('v1.2.3', 3)).toBe('v1');
	});

	it('counts bytes like UTF-8', () => {
		expect(utf8Length('a')).toBe(1);
		expect(utf8Length('é')).toBe(2);
		expect(utf8Length('日')).toBe(3);
		expect(utf8Length('𝒜')).toBe(4);
	});
});

describe('renameTarget', () => {
	it('is unchanged when the typed name is the current one, trimmed and in NFC', () => {
		const unchanged = { kind: 'unchanged' };
		// Names the server takes but vaultNameStem would tidy.
		expect(renameTarget('inbox/a--b.md', 'a--b')).toEqual(unchanged);
		expect(renameTarget('inbox/a  b.md', 'a  b')).toEqual(unchanged);
		expect(renameTarget('inbox/-lead.md', '-lead')).toEqual(unchanged);
		expect(renameTarget('inbox/.hidden.md', '.hidden')).toEqual(unchanged);
		expect(renameTarget('inbox/My Note.md', '  My Note  ')).toEqual(unchanged);
		// A legacy name stored in NFD, shown back as NFD or typed as NFC.
		expect(renameTarget(`inbox/${NFD_CAFE}.md`, NFD_CAFE)).toEqual(unchanged);
		expect(renameTarget(`inbox/${NFD_CAFE}.md`, NFC_CAFE)).toEqual(unchanged);
		expect(renameTarget(`inbox/${NFC_CAFE}.md`, NFD_CAFE)).toEqual(unchanged);
		// The file's own extension, typed or not.
		expect(renameTarget('inbox/a--b.md', 'a--b.md')).toEqual(unchanged);
		expect(renameTarget('photos/a  b.png', 'a  b.PNG')).toEqual(unchanged);
		// A name that itself ends in an extension, shown without the last one.
		expect(renameTarget('inbox/x.md.md', 'x.md')).toEqual(unchanged);
		expect(renameTarget('inbox/a.markdown.md', 'a.markdown')).toEqual(unchanged);
		expect(renameTarget('inbox/x.md.md', 'x.md.md')).toEqual(unchanged);
		// A stored space before the extension, which the field trims away.
		expect(renameTarget('inbox/a .md', 'a')).toEqual(unchanged);
		// A typed name that tidies to the current one.
		expect(renameTarget('inbox/a-b.md', 'a-b?')).toEqual(unchanged);
	});

	it('keeps a name the server takes as typed', () => {
		expect(renamedPath('inbox/old.md', 'a--b')).toBe('inbox/a--b.md');
		expect(renamedPath('inbox/old.md', 'two  spaces')).toBe('inbox/two  spaces.md');
		expect(renamedPath('inbox/old.md', '.hidden')).toBe('inbox/.hidden.md');
		expect(renamedPath('inbox/old.md', NFD_CAFE)).toBe(`inbox/${NFC_CAFE}.md`);
	});

	it('renames to a name that differs only by an extension the file does not have', () => {
		expect(renamedPath('inbox/x.md', 'x.md.md')).toBe('inbox/x.md.md');
		expect(renamedPath('inbox/x.md.md', 'x')).toBe('inbox/x.md');
	});

	it('makes any other name legal', () => {
		expect(renamedPath('inbox/old.md', 'Plan (v2)')).toBe('inbox/Plan v2.md');
		expect(renamedPath('inbox/old.md', 'a+b')).toBe('inbox/a-b.md');
		expect(renamedPath('work/a.md', 'x/y')).toBe('work/x-y.md');
	});

	it('keeps the folder and the extension of any file', () => {
		expect(renamedPath('photos/2026/IMG_1.jpeg', 'Beach')).toBe('photos/2026/Beach.jpeg');
		expect(renamedPath('photos/IMG_1.jpeg', 'Beach.jpeg')).toBe('photos/Beach.jpeg');
		expect(renamedPath('docs/a.pdf', 'Plan (v2).pdf')).toBe('docs/Plan v2.pdf');
		// Another extension is part of the name; the file keeps its own.
		expect(renamedPath('docs/a.pdf', 'b.png')).toBe('docs/b.png.pdf');
		// `.md` and `.markdown` are one kind.
		expect(renamedPath('lore/a.markdown', 'b.md')).toBe('lore/b.markdown');
		expect(renamedPath('Plan.md', 'Plan (v2).md')).toBe('Plan v2.md');
	});

	it('is invalid when nothing usable is left', () => {
		expect(renameTarget('inbox/a.md', '  ')).toEqual({ kind: 'invalid' });
		expect(renameTarget('inbox/a.md', '??')).toEqual({ kind: 'invalid' });
		expect(renameTarget('inbox/a.md', ' . ')).toEqual({ kind: 'invalid' });
		expect(renameTarget('inbox/a.md', '.md')).toEqual({ kind: 'invalid' });
		expect(renamedPath('inbox/a.md', '??')).toBeNull();
	});

	it('shows the name without a markdown extension', () => {
		expect(editableName('inbox/Weekly sync.md')).toBe('Weekly sync');
		expect(editableName('lore/a.markdown')).toBe('a');
		expect(editableName('photo.png')).toBe('photo.png');
	});
});

describe('findByPath', () => {
	const nfc = { path: `inbox/${NFC_CAFE}.md` };
	const legacy = { path: `old/${NFD_CAFE}.md` };
	const files = [nfc, legacy, { path: 'inbox/My Note.md' }];

	it('finds a stored NFC path from a link in either form', () => {
		expect(findByPath(files, `inbox/${NFC_CAFE}.md`)).toBe(nfc);
		expect(findByPath(files, `inbox/${NFD_CAFE}.md`)).toBe(nfc);
	});

	it('finds a legacy NFD path by its own bytes, or from an NFC link', () => {
		expect(findByPath(files, `old/${NFD_CAFE}.md`)).toBe(legacy);
		expect(findByPath(files, `old/${NFC_CAFE}.md`)).toBe(legacy);
	});

	it('prefers the NFC file when both forms are stored', () => {
		const both = [{ path: `inbox/${NFD_CAFE}.md` }, nfc];
		expect(findByPath(both, `inbox/${NFD_CAFE}.md`)).toBe(nfc);
	});

	it('finds nothing for a path that is not there', () => {
		expect(findByPath(files, 'inbox/gone.md')).toBeUndefined();
	});
});
