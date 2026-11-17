import { describe, expect, it } from 'vitest';
import { PAIRING_QR_USES_UNIVERSAL_LINK, pairingQrPayload } from './pairing';

/**
 * The QR payload is a cross-repo contract: whatever this emits, the iOS
 * approval screen has to parse. Getting it wrong is invisible on this side —
 * the code renders perfectly and simply fails to scan.
 */
describe('pairingQrPayload', () => {
	const id = '85A5C61C-2DD0-4E4E-9501-4BD4096C872E';
	const code = '925206';

	it('carries the pairing id', () => {
		const payload = pairingQrPayload(id, code, 'https://app.luminavault.fyi');
		const params = new URL(payload.replace('luminavault://', 'https://')).searchParams;
		expect(params.get('id')).toBe(id);
	});

	it('percent-encodes rather than trusting the input', () => {
		const payload = pairingQrPayload('a b&c=d', code, 'https://app.luminavault.fyi');
		expect(payload).toContain('id=a+b%26c%3Dd');
	});

	describe.runIf(PAIRING_QR_USES_UNIVERSAL_LINK)('as a universal link', () => {
		it('encodes a universal link on the given origin', () => {
			expect(pairingQrPayload(id, code, 'https://app-staging.luminavault.fyi')).toBe(
				`https://app-staging.luminavault.fyi/pair?id=${id}`
			);
		});

		it('falls back to an absolute production URL when there is no window', () => {
			// Runs in the node project, so `window` is undefined here — the same
			// path an SSR render takes. A relative payload would scan as garbage.
			expect(pairingQrPayload(id, code)).toBe(`https://app.luminavault.fyi/pair?id=${id}`);
		});

		it('never puts the confirmation code in the QR', () => {
			// The whole anti-phishing property: a scanned code that carries its
			// own confirmation proves nothing, because an attacker's printed QR
			// carries an attacker's pairing and a matching code.
			const payload = pairingQrPayload(id, code);
			expect(payload).not.toContain(code);
			expect(payload).not.toContain('code=');
		});
	});

	describe.skipIf(PAIRING_QR_USES_UNIVERSAL_LINK)('as the custom scheme', () => {
		it('still encodes the custom scheme the shipped app parses', () => {
			// Flipping the switch before an app build that understands universal
			// links would break scanning for everyone on the current TestFlight.
			expect(pairingQrPayload(id, code)).toBe(`luminavault://pair?id=${id}&code=${code}`);
		});

		it('keeps the code in the legacy payload, which has no way to ask for it', () => {
			// Builds that scan the custom scheme cannot prompt for a code, so
			// removing it there would break approval outright. The form retires
			// with the switch.
			expect(pairingQrPayload(id, code)).toContain(`code=${code}`);
		});
	});
});
