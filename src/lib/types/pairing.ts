/** Pairing DTOs from PairingController.swift (not fully in OpenAPI). */

export interface PairingStartResponse {
	pairingId: string;
	code: string;
	expiresAt: number;
}

export interface PairingApproveRequest {
	code: string;
}

export interface PairingPollResponse {
	approved: boolean;
	userId?: string;
	email?: string;
	accessToken?: string;
	refreshToken?: string;
	expiresIn?: number;
	vaultInitialized?: boolean;
}

/**
 * QR payload.
 *
 * A custom scheme (`luminavault://pair?…`) is unreadable to the iPhone camera —
 * no installed app claims it, so Camera answers "No usable data found", which
 * reads as a broken code rather than the wrong scanner. A universal link on the
 * app's own origin opens the app when it is installed and lands on `/pair` when
 * it is not.
 *
 * **The confirmation code is deliberately absent from the universal link.**
 * A QR is not evidence of anything — anyone can print one, and a pairing on the
 * real host is free to start. If the code travels inside the code being
 * scanned, the app and the browser learn it from the same source, and the
 * "does this match?" step verifies nothing: an attacker's poster carries an
 * attacker's pairing and an attacker's code, which of course agree. Keeping the
 * code on the browser screen alone means approving requires seeing the screen
 * that started the sign-in.
 *
 * The legacy custom-scheme payload keeps carrying the code, because builds that
 * scan it have no way to ask for one. That form disappears when the switch
 * below flips.
 *
 * `origin` defaults to the page's own, so a staging or local build encodes its
 * own host rather than production's.
 *
 * NOTE: the app must be able to parse this form before the switch is flipped —
 * builds older than the one that added universal-link parsing understand only
 * the custom scheme. `PAIRING_QR_USES_UNIVERSAL_LINK` is the switch.
 */
export const PAIRING_QR_USES_UNIVERSAL_LINK = false;

export function pairingQrPayload(pairingId: string, code: string, origin?: string): string {
	if (!PAIRING_QR_USES_UNIVERSAL_LINK) {
		const legacy = new URLSearchParams({ id: pairingId, code });
		return `luminavault://pair?${legacy.toString()}`;
	}
	const base =
		origin ??
		(typeof window === 'undefined' ? 'https://app.luminavault.fyi' : window.location.origin);
	return `${base}/pair?${new URLSearchParams({ id: pairingId }).toString()}`;
}
