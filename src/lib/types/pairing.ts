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

/** QR payload: luminavault://pair?id={pairingId}&code={code} */
export function pairingQrPayload(pairingId: string, code: string): string {
	const params = new URLSearchParams({ id: pairingId, code });
	return `luminavault://pair?${params.toString()}`;
}
