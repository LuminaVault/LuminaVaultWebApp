/// Client-side hints for the BYO-Hermes connection form.
///
/// Two first-run mistakes dominate: pasting the Hermes **dashboard** URL
/// (`:9119`) instead of the OpenAI-compatible `api_server` (`:8642`), and
/// pasting a Tailscale address that the managed server cannot route to.
/// Both save fine and then fail at `POST /v1/settings/hermes/test` with a
/// bare error code, so we catch them in the form instead.

/// Port the Hermes `api_server` listens on. This is what LuminaVault talks to.
export const HERMES_API_SERVER_PORT = 8642;

/// Port the Hermes web dashboard listens on. Hermes Desktop connects here;
/// LuminaVault never does — `/v1/models` returns a 302 to the login page and
/// the server's no-redirect probe client treats that as a failure.
export const HERMES_DASHBOARD_PORT = 9119;

/// Tailscale address ranges, mirroring `SSRFGuard.isTailscale()` in
/// `LuminaVaultServer/Sources/App/Settings/SSRFGuard.swift`. Keep the two in
/// sync: IPv4 CGNAT 100.64.0.0/10 and the fixed IPv6 ULA prefix
/// fd7a:115c:a1e0::/48.
const TAILSCALE_IPV6_PREFIX = 'fd7a:115c:a1e0:';

function parseIPv4(host: string): [number, number, number, number] | null {
	const parts = host.split('.');
	if (parts.length !== 4) return null;
	const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
	if (octets.some((o) => Number.isNaN(o) || o > 255)) return null;
	return octets as [number, number, number, number];
}

/// `true` when the host is a Tailscale address or a MagicDNS name.
///
/// The server resolves hostnames before classifying them; the browser can't,
/// so we additionally match the `.ts.net` suffix by name — that's how a
/// MagicDNS host is written in practice.
export function isTailnetHost(host: string): boolean {
	const lower = host
		.trim()
		.toLowerCase()
		.replace(/^\[|\]$/g, '');
	if (!lower) return false;
	if (lower === 'ts.net' || lower.endsWith('.ts.net')) return true;
	if (lower.startsWith(TAILSCALE_IPV6_PREFIX)) return true;
	const v4 = parseIPv4(lower);
	if (v4) return v4[0] === 100 && v4[1] >= 64 && v4[1] <= 127;
	return false;
}

export interface HermesURLWarning {
	kind: 'tailnet' | 'dashboard-port' | 'insecure-scheme';
	message: string;
}

/// Inspects a base URL as the user types and returns the warnings worth
/// surfacing. Returns `[]` for anything unparseable — the field is still being
/// typed, and the server validates authoritatively on save.
export function inspectHermesBaseURL(rawURL: string): HermesURLWarning[] {
	const trimmed = rawURL.trim();
	if (!trimmed) return [];

	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return [];
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return [];

	const warnings: HermesURLWarning[] = [];

	if (url.port === String(HERMES_DASHBOARD_PORT)) {
		warnings.push({
			kind: 'dashboard-port',
			message: `Port ${HERMES_DASHBOARD_PORT} is the Hermes dashboard, which Hermes Desktop uses. LuminaVault needs the API server on port ${HERMES_API_SERVER_PORT}.`
		});
	}

	if (isTailnetHost(url.hostname)) {
		warnings.push({
			kind: 'tailnet',
			message:
				'That looks like a Tailscale address. It works only if this web app is signed into a LuminaVault server on the same tailnet (self-host). The managed cloud API cannot reach 100.x or *.ts.net — use a Cloudflare Tunnel or a public HTTPS hostname instead. Prefer the 100.x IP if MagicDNS fails inside Docker.'
		});
	} else if (url.protocol === 'http:') {
		warnings.push({
			kind: 'insecure-scheme',
			message:
				'Plain http sends your Hermes credentials unencrypted, and LuminaVault rejects it by default. Use https.'
		});
	}

	return warnings;
}

/// Stable error codes from `HermesConfigController.TestError` in
/// `LuminaVaultServer/Sources/App/Settings/HermesConfigController.swift`.
/// The server deliberately never forwards the upstream response body, so
/// these codes are all we get — turn them into something a user can act on.
const TEST_ERROR_COPY: Record<string, string> = {
	timeout:
		'Hermes did not respond in time. Check that it is running and reachable from the internet.',
	tls_error:
		'The TLS handshake failed. Check the certificate on your Hermes hostname — self-signed certificates are not accepted.',
	http_4xx: `Hermes rejected the request. Check that the URL points at the API server (port ${HERMES_API_SERVER_PORT}, not the dashboard on ${HERMES_DASHBOARD_PORT}) and that the token matches API_SERVER_KEY.`,
	http_5xx: 'Hermes returned a server error. Check its logs, then test again.',
	ssrf_rejected:
		'That address is not allowed. It must be a public https hostname — private, loopback, and link-local addresses are blocked.',
	decrypt_failed: 'Stored credentials could not be read. Re-enter your token and save again.',
	unreachable:
		'Could not reach Hermes. From the managed cloud API, a tailnet or private address will not work — use a Cloudflare Tunnel or public HTTPS. A self-hosted LuminaVault on the same tailnet can use http://100.x:8642.',
	no_hermes_config: 'No Hermes connection saved yet. Save one, then test.'
};

/// Maps a server error message to actionable copy. Falls back to `null` when
/// the message isn't a code we recognise, so callers keep their own default.
export function describeHermesTestError(message: string | null | undefined): string | null {
	if (!message) return null;
	const code = message.trim();
	if (code in TEST_ERROR_COPY) return TEST_ERROR_COPY[code];
	if (code.startsWith('invalid_base_url:')) {
		return 'That URL was rejected. It must be a public https URL with a hostname — private, loopback, and link-local addresses are blocked.';
	}
	return null;
}
