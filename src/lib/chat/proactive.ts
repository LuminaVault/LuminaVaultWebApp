/**
 * Proactive messages — the ones Hermie posts without being asked (the
 * morning briefing, a standing task that fired).
 *
 * The Muse contract gives them the ordinary agent bubble plus an 11px
 * uppercase caption above it. The server says who sent the message with
 * `sourceLabel`, which is a machine name (`daily-brief`, `job-weather-watch`),
 * never a title, so the copy a person reads is decided here.
 */

export type MessageOrigin = 'reply' | 'proactive';

/** Anything the wire sends that is not exactly `proactive` is an ordinary
 *  reply: a missing field (older server) or a value a newer server added. */
export function messageOrigin(raw: unknown): MessageOrigin {
	return raw === 'proactive' ? 'proactive' : 'reply';
}

export interface CaptionInput {
	origin?: MessageOrigin | null;
	sourceLabel?: string | null;
	/** ISO timestamp of the message, for the briefing's time. */
	createdAt?: string | null;
}

/** `sourceLabel` a standing task's message carries: `job-<slug>`. */
export function isStandingTaskLabel(label: string): boolean {
	return label === 'job' || label.startsWith('job-');
}

/** `24h HH:MM` in `timeZone` (the viewer's own when omitted). */
export function clockTime(iso: string, timeZone?: string): string | null {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return null;
	return new Intl.DateTimeFormat('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone
	}).format(date);
}

/** `daily-brief` → `Daily brief`. */
export function humanizeLabel(label: string): string {
	const words = label.trim().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The caption above a proactive bubble, or `null` for an ordinary reply.
 * Case is left to CSS, which uppercases it.
 */
export function proactiveCaption(message: CaptionInput, timeZone?: string): string | null {
	if (message.origin !== 'proactive') return null;
	const label = message.sourceLabel?.trim() ?? '';
	if (label === 'daily-brief') {
		const time = message.createdAt ? clockTime(message.createdAt, timeZone) : null;
		return time ? `Briefing · ${time}` : 'Briefing';
	}
	if (isStandingTaskLabel(label)) return 'Standing task';
	if (label.length === 0) return 'From Hermie';
	return `From ${humanizeLabel(label)}`;
}
