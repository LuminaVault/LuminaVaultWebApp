/**
 * A five-field cron expression as a sentence — "Every day at 8:00".
 *
 * Covers the shapes the job classifier actually produces (daily, weekdays,
 * given weekdays, monthly, hourly, every N minutes/hours) and returns `null`
 * for anything else, so the caller can fall back to the server's own
 * `scheduleHuman` or the raw expression rather than show a wrong sentence.
 * Times are 24-hour, as the Muse contract writes them.
 */

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_ALIASES: Record<string, number> = {
	sun: 0,
	mon: 1,
	tue: 2,
	wed: 3,
	thu: 4,
	fri: 5,
	sat: 6
};

const MACROS: Record<string, string> = {
	'@hourly': '0 * * * *',
	'@daily': '0 0 * * *',
	'@midnight': '0 0 * * *',
	'@weekly': '0 0 * * 0',
	'@monthly': '0 0 1 * *'
};

function integer(field: string, min: number, max: number): number | null {
	if (!/^\d+$/.test(field)) return null;
	const value = Number(field);
	return value >= min && value <= max ? value : null;
}

/** `*` / `*\/N` step, or `null` when the field is not one. */
function step(field: string, min: number, max: number): number | null {
	if (field === '*') return 1;
	const match = /^\*\/(\d+)$/.exec(field);
	if (!match) return null;
	const n = Number(match[1]);
	return n >= min && n <= max ? n : null;
}

/** A comma list of values and `a-b` ranges, expanded and sorted. */
function list(
	field: string,
	min: number,
	max: number,
	alias?: Record<string, number>
): number[] | null {
	const out = new Set<number>();
	for (const part of field.split(',')) {
		const range = part.split('-');
		if (range.length > 2) return null;
		const parsed = range.map((raw) => {
			const key = raw.toLowerCase();
			if (alias && key in alias) return alias[key];
			// Cron allows 7 for Sunday.
			if (alias && raw === '7') return 0;
			return integer(raw, min, max);
		});
		const bounds = parsed.filter((value) => value !== null);
		if (bounds.length !== parsed.length) return null;
		const [from, to = from] = bounds;
		if (to < from) return null;
		for (let value = from; value <= to; value++) out.add(value);
	}
	return [...out].sort((a, b) => a - b);
}

function joinWords(words: string[]): string {
	if (words.length <= 1) return words.join('');
	return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

function ordinal(n: number): string {
	const tens = n % 100;
	if (tens >= 11 && tens <= 13) return `${n}th`;
	return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

function clock(hour: number, minute: number): string {
	return `${hour}:${String(minute).padStart(2, '0')}`;
}

function days(dow: number[]): string | null {
	const key = dow.join(',');
	if (key === '0,1,2,3,4,5,6') return 'Every day';
	if (key === '1,2,3,4,5') return 'Every weekday';
	if (key === '0,6') return 'Every weekend';
	// Monday-first reads more naturally than cron's Sunday-first.
	const ordered = [...dow.filter((d) => d !== 0), ...dow.filter((d) => d === 0)];
	return `Every ${joinWords(ordered.map((d) => DAY_NAMES[d]))}`;
}

export function humanCron(expression: string | null | undefined): string | null {
	if (!expression) return null;
	const trimmed = expression.trim().toLowerCase();
	const fields = (MACROS[trimmed] ?? trimmed).split(/\s+/);
	if (fields.length !== 5) return null;
	const [minuteField, hourField, domField, monthField, dowField] = fields;
	if (monthField !== '*') return null;

	// Every N minutes: `*/N * * * *`.
	const minuteStep = step(minuteField, 1, 59);
	if (minuteStep !== null && hourField === '*' && domField === '*' && dowField === '*') {
		return minuteStep === 1 ? 'Every minute' : `Every ${minuteStep} minutes`;
	}

	const minute = integer(minuteField, 0, 59);
	if (minute === null) return null;

	// Hourly: `M * * * *` / `M */N * * *`.
	const hourStep = step(hourField, 1, 23);
	if (hourStep !== null) {
		if (domField !== '*' || dowField !== '*') return null;
		const past = minute === 0 ? '' : ` at ${minute} past`;
		return hourStep === 1 ? `Every hour${past}` : `Every ${hourStep} hours${past}`;
	}

	const hours = list(hourField, 0, 23);
	if (!hours || hours.length === 0) return null;
	const at = `at ${joinWords(hours.map((hour) => clock(hour, minute)))}`;

	if (domField !== '*') {
		if (dowField !== '*') return null;
		const dom = list(domField, 1, 31);
		if (!dom) return null;
		return `Every month on the ${joinWords(dom.map(ordinal))} ${at}`;
	}

	const dow = dowField === '*' ? [0, 1, 2, 3, 4, 5, 6] : list(dowField, 0, 6, DAY_ALIASES);
	if (!dow || dow.length === 0) return null;
	const when = days(dow);
	return when ? `${when} ${at}` : null;
}

/** What the card shows: our sentence, else the server's, else the cron. */
export function scheduleText(cron: string | null | undefined, serverHuman?: string | null): string {
	return humanCron(cron) || serverHuman?.trim() || cron?.trim() || '';
}
