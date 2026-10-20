/**
 * Content for the hero's card wall. Each card is a small fragment of what a
 * vault holds or does — a lumen, a recall, an agent acting — so the wall reads
 * as the product rather than as decoration. Edit freely; `HeroCardWall`
 * places them, front row first.
 */

export type HeroCard =
	| { kind: 'note'; title: string; body: string; links: string[]; tags: string[] }
	| { kind: 'graph'; label: string; count: string }
	| { kind: 'agent'; agent: string; actions: string[]; when: string }
	| { kind: 'capture'; source: string; title: string; seconds: string }
	| { kind: 'recall'; query: string; hits: { title: string; score: string }[] }
	| { kind: 'brief'; day: string; items: string[] }
	| { kind: 'gateway'; via: string; from: string; text: string }
	| { kind: 'image'; src: string };

const note = (title: string, body: string, links: string[], tags: string[]): HeroCard => ({
	kind: 'note',
	title,
	body,
	links,
	tags
});

// 15 slots: indices 0, 4, 7, 10 and 14 show on phones, so those carry the
// strongest cards.
export const frontRow: HeroCard[] = [
	note(
		'Pricing call',
		'Annual first, BYO tier for the self-hosters.',
		['Roadmap Q4', 'Stripe notes'],
		['#decision']
	),
	{ kind: 'image', src: '/brand/hermie-hero.webp' },
	{ kind: 'capture', source: 'Voice memo', title: 'Idea on the walk home', seconds: '0:42' },
	{ kind: 'gateway', via: 'Telegram', from: 'You', text: 'Save this thread and remind me Friday' },
	{
		kind: 'recall',
		query: 'what did Ana say about the launch?',
		hits: [
			{ title: 'Call notes · Oct 14', score: '0.92' },
			{ title: 'Launch checklist', score: '0.81' },
			{ title: 'Ana — 1:1', score: '0.77' }
		]
	},
	note(
		'Reading: Gödel, Escher, Bach',
		'Strange loops show up again in the agent memory design.',
		['Hofstadter', 'Memory design'],
		['#books']
	),
	{ kind: 'image', src: '/brand/neural-network.webp' },
	{
		kind: 'agent',
		agent: 'Hermes',
		actions: ['Filed 3 notes into Research', 'Linked [[Pricing call]]', 'Drafted a reply to Ana'],
		when: 'while you slept'
	},
	{ kind: 'graph', label: 'Constellation', count: '1,204 lumens' },
	note(
		'Trip — Lisbon',
		'Book the tram tour. Ask Rui about the tasca near Graça.',
		['Lisbon', 'Rui'],
		['#travel']
	),
	{
		kind: 'brief',
		day: 'Tuesday brief',
		items: ['2 commitments due', 'Ana replied on launch', '5 new lumens from Telegram']
	},
	{
		kind: 'capture',
		source: 'Web clip',
		title: 'Why agents need long-term memory',
		seconds: 'arxiv.org'
	},
	{ kind: 'image', src: '/brand/splash-hero.webp' },
	{
		kind: 'gateway',
		via: 'WhatsApp',
		from: 'Hermes',
		text: 'Your Lisbon notes are in one place now.'
	},
	note(
		'Weekly review',
		'Three things shipped. One thing to drop.',
		['Goals 2026', 'Retro'],
		['#review']
	)
];

export const backRow: HeroCard[] = [
	{ kind: 'image', src: '/brand/mascot-premium.webp' },
	note('Sleep experiment', 'No screens after 22:00 — week 2.', ['Health log'], ['#health']),
	{ kind: 'graph', label: 'Research cluster', count: '86 lumens' },
	{ kind: 'capture', source: 'Photo', title: 'Whiteboard — sync architecture', seconds: 'OCR' },
	note('Book club', 'Next: The Dispossessed. Bring questions.', ['Le Guin'], ['#books']),
	{ kind: 'image', src: '/brand/get-started-hero.webp' },
	{
		kind: 'agent',
		agent: 'Hermes',
		actions: ['Summarised 12 links', 'Tagged #research'],
		when: '2 min ago'
	},
	note('Recipe — shakshuka', 'Less cumin next time. Feta at the end.', ['Cooking'], ['#home']),
	{ kind: 'gateway', via: 'Matrix', from: 'You', text: 'remember: Ana prefers async' },
	{
		kind: 'recall',
		query: 'my notes on sync conflicts',
		hits: [
			{ title: 'CRDT reading', score: '0.88' },
			{ title: 'Whiteboard OCR', score: '0.74' }
		]
	},
	note('Ideas inbox', 'A vault per project? Or tags and views?', ['Vault design'], ['#idea']),
	{ kind: 'brief', day: 'Friday brief', items: ['Weekly review ready', '1 commitment slipped'] },
	{ kind: 'image', src: '/brand/hermie-hero.webp' },
	note('Talk outline', 'Memory is the moat. Show the graph live.', ['Conference'], ['#talks'])
];
