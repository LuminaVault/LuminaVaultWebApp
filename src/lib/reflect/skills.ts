/**
 * The three reflection skills, ported from the iOS app's `ReflectionSkill.swift`.
 *
 * `name` is the path segment the server registers each synth-cluster skill
 * under — `POST /v1/skills/{name}/run` — so it is a contract, not a label.
 *
 * `topicRequired` is the one behavioural difference between them: beliefs
 * traces how a stance changed, which needs something to trace, while the other
 * two can run open-ended across the whole vault.
 */

export type ReflectionSkill = {
	name: 'patterns' | 'contradictions' | 'beliefs';
	title: string;
	subtitle: string;
	topicRequired: boolean;
	placeholder: string;
};

export const REFLECTION_SKILLS: ReflectionSkill[] = [
	{
		name: 'patterns',
		title: 'Patterns',
		subtitle: 'Find themes across your notes',
		topicRequired: false,
		placeholder: 'Optional: focus area (e.g. "productivity")'
	},
	{
		name: 'contradictions',
		title: 'Contradictions',
		subtitle: 'Spot clashing ideas',
		topicRequired: false,
		placeholder: 'Optional: domain (e.g. "javascript frameworks")'
	},
	{
		name: 'beliefs',
		title: 'Beliefs',
		subtitle: 'Trace stance evolution',
		topicRequired: true,
		placeholder: 'Required: topic (e.g. "remote work")'
	}
];

export function findSkill(name: string): ReflectionSkill | undefined {
	return REFLECTION_SKILLS.find((skill) => skill.name === name);
}

/** Whether this skill can run with the topic the user has typed. */
export function canRun(skill: ReflectionSkill, topic: string): boolean {
	return !skill.topicRequired || topic.trim().length > 0;
}
