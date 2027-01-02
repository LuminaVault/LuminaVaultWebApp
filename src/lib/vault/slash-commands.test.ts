import { describe, expect, it } from 'vitest';
import { detectSlashTrigger, filterSlashCommands } from './slash-commands.js';

describe('detectSlashTrigger', () => {
	it('triggers at start of line', () => {
		expect(detectSlashTrigger('/')).toEqual({ startInLine: 0, query: '' });
		expect(detectSlashTrigger('/hea')).toEqual({ startInLine: 0, query: 'hea' });
	});

	it('triggers after whitespace', () => {
		expect(detectSlashTrigger('hello /task')).toEqual({ startInLine: 6, query: 'task' });
	});

	it('does NOT trigger inside URLs or file paths', () => {
		expect(detectSlashTrigger('https://example.com/path')).toBeNull();
		expect(detectSlashTrigger('notes/daily/2027')).toBeNull();
		expect(detectSlashTrigger('foo/bar')).toBeNull();
	});
});

describe('filterSlashCommands', () => {
	it('matches formatting blocks and workflows', () => {
		expect(filterSlashCommands('quiz').map((c) => c.id)).toEqual(['quiz-me']);
		expect(filterSlashCommands('todo').map((c) => c.id)).toEqual(['checklist']);
		expect(filterSlashCommands('').length).toBeGreaterThanOrEqual(14);
	});
});
