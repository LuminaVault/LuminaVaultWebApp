import { describe, expect, it } from 'vitest';
import { describeHermesTestError, inspectHermesBaseURL, isTailnetHost } from './hermes-endpoint';

describe('isTailnetHost', () => {
	it('matches the Tailscale CGNAT range', () => {
		expect(isTailnetHost('100.64.0.1')).toBe(true);
		expect(isTailnetHost('100.105.117.67')).toBe(true);
		expect(isTailnetHost('100.127.255.254')).toBe(true);
	});

	it('does not match public addresses that merely start with 100', () => {
		expect(isTailnetHost('100.63.0.1')).toBe(false);
		expect(isTailnetHost('100.128.0.1')).toBe(false);
		expect(isTailnetHost('178.105.244.185')).toBe(false);
	});

	it('matches MagicDNS names and the Tailscale IPv6 prefix', () => {
		expect(isTailnetHost('hermes-vps-2.tail562587.ts.net')).toBe(true);
		expect(isTailnetHost('fd7a:115c:a1e0::5d38:7544')).toBe(true);
	});

	it('ignores unrelated hosts', () => {
		expect(isTailnetHost('hermes.example.com')).toBe(false);
		expect(isTailnetHost('')).toBe(false);
	});
});

describe('inspectHermesBaseURL', () => {
	it('returns nothing for a well-formed public https URL', () => {
		expect(inspectHermesBaseURL('https://hermes.example.com')).toEqual([]);
	});

	it('flags the dashboard port', () => {
		const kinds = inspectHermesBaseURL('https://hermes.example.com:9119').map((w) => w.kind);
		expect(kinds).toContain('dashboard-port');
	});

	it('flags a tailnet address and distinguishes SaaS from self-host', () => {
		const warning = inspectHermesBaseURL('http://100.105.117.67:8642').find(
			(w) => w.kind === 'tailnet'
		);
		expect(warning).toBeTruthy();
		expect(warning?.message).toContain('managed cloud API cannot reach');
		expect(warning?.message).toContain('self-host');
	});

	it('does not double-warn about http on a tailnet address', () => {
		const kinds = inspectHermesBaseURL('http://100.105.117.67:8642').map((w) => w.kind);
		expect(kinds).not.toContain('insecure-scheme');
	});

	it('flags plain http on a public host', () => {
		const kinds = inspectHermesBaseURL('http://hermes.example.com:8642').map((w) => w.kind);
		expect(kinds).toContain('insecure-scheme');
	});

	it('stays quiet while the field is still being typed', () => {
		expect(inspectHermesBaseURL('')).toEqual([]);
		expect(inspectHermesBaseURL('https://')).toEqual([]);
		expect(inspectHermesBaseURL('not a url')).toEqual([]);
	});
});

describe('describeHermesTestError', () => {
	it('explains the most likely first-run mistake', () => {
		expect(describeHermesTestError('http_4xx')).toContain('8642');
	});

	it('maps every documented code', () => {
		for (const code of [
			'timeout',
			'tls_error',
			'http_4xx',
			'http_5xx',
			'ssrf_rejected',
			'decrypt_failed',
			'unreachable'
		]) {
			expect(describeHermesTestError(code)).toBeTruthy();
		}
	});

	it('handles the parameterised save rejection', () => {
		expect(describeHermesTestError('invalid_base_url:privateAddress("10.0.0.1")')).toBeTruthy();
	});

	it('returns null for anything it does not recognise', () => {
		expect(describeHermesTestError('something else')).toBeNull();
		expect(describeHermesTestError(null)).toBeNull();
		expect(describeHermesTestError('')).toBeNull();
	});
});
