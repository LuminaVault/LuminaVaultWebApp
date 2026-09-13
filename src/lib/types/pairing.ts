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
 * `origin` defaults to the page's own, so a staging or local build encodes its
 * own host rather than production's.
 *
 * NOTE: the app must be able to parse this form before the switch is flipped —
 * builds older than the one that added universal-link parsing understand only
 * the custom scheme. `PAIRING_QR_USES_UNIVERSAL_LINK` is the switch.
 */
export const PAIRING_QR_USES_UNIVERSAL_LINK = false;

export function pairingQrPayload(pairingId: string, code: string, origin?: string): string {
	const params = new URLSearchParams({ id: pairingId, code });
	if (!PAIRING_QR_USES_UNIVERSAL_LINK) return `luminavault://pair?${params.toString()}`;
	const base =
		origin ??
		(typeof window === 'undefined' ? 'https://app.luminavault.fyi' : window.location.origin);
	return `${base}/pair?${params.toString()}`;
}
