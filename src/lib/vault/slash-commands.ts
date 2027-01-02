/**
 * Slash command definitions and trigger detection for the Live Preview editor.
 * Triggers only at the start of a line or immediately after whitespace so URLs
 * (`https://...`) and file paths never open the menu accidentally.
 */

export type SlashWorkflowID = 'recap-meeting' | 'draft-reply' | 'extract-reminders' | 'quiz-me';

export type SlashCommand =
	| {
			id: string;
			group: 'Blocks';
			label: string;
			description: string;
			keywords: string[];
			insert: string;
	  }
	| {
			id: SlashWorkflowID;
			group: 'Workflows';
			label: string;
			description: string;
			keywords: string[];
			workflow: SlashWorkflowID;
	  };

export const SLASH_COMMANDS: SlashCommand[] = [
	{
		id: 'h1',
		group: 'Blocks',
		label: 'Heading 1',
		description: 'Large section heading',
		keywords: ['h1', 'title', 'heading'],
		insert: '# '
	},
	{
		id: 'h2',
		group: 'Blocks',
		label: 'Heading 2',
		description: 'Medium section heading',
		keywords: ['h2', 'subtitle', 'heading'],
		insert: '## '
	},
	{
		id: 'h3',
		group: 'Blocks',
		label: 'Heading 3',
		description: 'Small section heading',
		keywords: ['h3', 'heading'],
		insert: '### '
	},
	{
		id: 'bullet',
		group: 'Blocks',
		label: 'Bullet list',
		description: 'Simple bulleted list',
		keywords: ['ul', 'list', 'bullet'],
		insert: '- '
	},
	{
		id: 'numbered',
		group: 'Blocks',
		label: 'Numbered list',
		description: 'Ordered numbered list',
		keywords: ['ol', 'list', 'number'],
		insert: '1. '
	},
	{
		id: 'checklist',
		group: 'Blocks',
		label: 'Checklist / Task',
		description: 'Trackable to-do item',
		keywords: ['todo', 'task', 'check', 'checkbox'],
		insert: '- [ ] '
	},
	{
		id: 'quote',
		group: 'Blocks',
		label: 'Quote / Callout',
		description: 'Highlighted blockquote',
		keywords: ['quote', 'callout', 'note'],
		insert: '> '
	},
	{
		id: 'code',
		group: 'Blocks',
		label: 'Code block',
		description: 'Fenced monospace snippet',
		keywords: ['code', 'fence', 'snippet'],
		insert: '```\n\n```'
	},
	{
		id: 'divider',
		group: 'Blocks',
		label: 'Divider',
		description: 'Horizontal rule',
		keywords: ['hr', 'rule', 'line', 'divider'],
		insert: '---\n'
	},
	{
		id: 'table',
		group: 'Blocks',
		label: 'Table',
		description: '3-column Markdown table',
		keywords: ['table', 'grid', 'columns'],
		insert: '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n'
	},
	{
		id: 'recap-meeting',
		group: 'Workflows',
		label: 'Recap meeting',
		description: 'Extract decisions, owners, and action items',
		keywords: ['recap', 'meeting', 'summary', 'decisions'],
		workflow: 'recap-meeting'
	},
	{
		id: 'draft-reply',
		group: 'Workflows',
		label: 'Draft reply',
		description: 'Draft a clear, concise reply from this note',
		keywords: ['draft', 'reply', 'email', 'message'],
		workflow: 'draft-reply'
	},
	{
		id: 'extract-reminders',
		group: 'Workflows',
		label: 'Extract reminders',
		description: 'Pull dated action items into Tasks',
		keywords: ['reminders', 'tasks', 'extract', 'action'],
		workflow: 'extract-reminders'
	},
	{
		id: 'quiz-me',
		group: 'Workflows',
		label: 'Quiz me on this note',
		description: 'Generate active-recall questions from this note',
		keywords: ['quiz', 'recall', 'study', 'questions'],
		workflow: 'quiz-me'
	}
];

export interface SlashTrigger {
	/** Offset inside the line where `/` starts. */
	startInLine: number;
	query: string;
}

/**
 * Returns the active `/` command trigger before the cursor on the current line,
 * or null if the `/` is part of a URL/path (not preceded by start-of-line or whitespace).
 */
export function detectSlashTrigger(lineBeforeCursor: string): SlashTrigger | null {
	const match = /(^|\s)\/([a-zA-Z0-9 _-]{0,24})$/.exec(lineBeforeCursor);
	if (!match) return null;
	const leading = match[1] ?? '';
	const query = match[2] ?? '';
	const startInLine = match.index + leading.length;
	return { startInLine, query };
}

export function filterSlashCommands(query: string): SlashCommand[] {
	const q = query.trim().toLowerCase();
	if (!q) return SLASH_COMMANDS;
	return SLASH_COMMANDS.filter(
		(cmd) =>
			cmd.label.toLowerCase().includes(q) ||
			cmd.description.toLowerCase().includes(q) ||
			cmd.keywords.some((k) => k.includes(q))
	);
}
