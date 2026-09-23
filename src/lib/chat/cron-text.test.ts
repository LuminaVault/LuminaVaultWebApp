import { describe, expect, it } from 'vitest';
import { humanCron, scheduleText } from './cron-text';

describe('humanCron', () => {
	it.each([
		['0 8 * * *', 'Every day at 8:00'],
		['30 7 * * *', 'Every day at 7:30'],
		['0 0 * * *', 'Every day at 0:00'],
		['0 8,18 * * *', 'Every day at 8:00 and 18:00'],
		['0 9 * * 1-5', 'Every weekday at 9:00'],
		['0 9 * * mon-fri', 'Every weekday at 9:00'],
		['0 10 * * 0,6', 'Every weekend at 10:00'],
		['0 9 * * 1', 'Every Monday at 9:00'],
		['0 9 * * 7', 'Every Sunday at 9:00'],
		['15 17 * * 1,3,5', 'Every Monday, Wednesday and Friday at 17:15'],
		['0 9 * * 0,1', 'Every Monday and Sunday at 9:00'],
		['0 9 * * *', 'Every day at 9:00'],
		['0 9 * * 0-6', 'Every day at 9:00'],
		['0 9 1 * *', 'Every month on the 1st at 9:00'],
		['0 9 2,22,23 * *', 'Every month on the 2nd, 22nd and 23rd at 9:00'],
		['0 9 11 * *', 'Every month on the 11th at 9:00'],
		['0 * * * *', 'Every hour'],
		['15 * * * *', 'Every hour at 15 past'],
		['0 */6 * * *', 'Every 6 hours'],
		['*/15 * * * *', 'Every 15 minutes'],
		['* * * * *', 'Every minute'],
		['@daily', 'Every day at 0:00'],
		['@weekly', 'Every Sunday at 0:00'],
		['@hourly', 'Every hour'],
		['  0   8 * *   *  ', 'Every day at 8:00']
	])('%s → %s', (cron, expected) => {
		expect(humanCron(cron)).toBe(expected);
	});

	it.each([
		['', 'empty'],
		['0 8 * *', 'four fields'],
		['0 8 * * * *', 'six fields'],
		['0 8 * 1 *', 'a month restriction'],
		['0 8 1 * 1', 'both day fields'],
		['61 8 * * *', 'an out-of-range minute'],
		['0 25 * * *', 'an out-of-range hour'],
		['0 8 * * 9', 'an unknown weekday'],
		['0 8 * * 5-1', 'a backwards range'],
		['0 */6 * * 1', 'a stepped hour on given days'],
		['*/5 8 * * *', 'minute steps within an hour'],
		['bogus', 'garbage']
	])('declines %s (%s)', (cron) => {
		expect(humanCron(cron)).toBeNull();
	});

	it('declines nothing at all', () => {
		expect(humanCron(null)).toBeNull();
		expect(humanCron(undefined)).toBeNull();
	});
});

describe('scheduleText', () => {
	it('prefers our sentence, then the server’s, then the cron itself', () => {
		expect(scheduleText('0 8 * * *', 'Every day at 8:00 AM')).toBe('Every day at 8:00');
		expect(scheduleText('0 8 * 1 *', 'Every day in January at 8 AM')).toBe(
			'Every day in January at 8 AM'
		);
		expect(scheduleText('0 8 * 1 *', '  ')).toBe('0 8 * 1 *');
		expect(scheduleText(null, null)).toBe('');
	});
});
