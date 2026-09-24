/**
 * `/v1/hermes/mirror/*` — the user's own Hermes mirrored into LuminaVault.
 *
 * One typed function per route, all going through the session's `ApiClient`
 * so auth, refresh and the `hvJson` key mapping behave like every other call.
 * The server answers transport failures with stable codes in a Hummingbird
 * `{"error":{"message":"<code>"}}` envelope (see
 * `LuminaVaultServer/Sources/App/Hermes/Mirror/HermesMirrorController.swift`);
 * `describeHermesMirrorError` turns those into copy that says what to do, and
 * is the only place that copy lives.
 */

import type { RequestOptions } from '#lib/api/client.js';
import { formatSettingsError, readHttpErrorMessage } from '#lib/settings/errors.js';
import type { components } from '#lib/types/generated/api.js';

export type HermesMirrorStatus = components['schemas']['HermesMirrorStatusDTO'];
export type HermesMirrorSyncScope = components['schemas']['HermesMirrorSyncScope'];
export type HermesMirrorSyncStatus = components['schemas']['HermesMirrorSyncStatus'];
export type HermesMirrorVaultState = components['schemas']['HermesMirrorVaultState'];
export type HermesMirrorTransportKind = components['schemas']['HermesMirrorTransportKind'];
export type HermesDashboardAuthMode = components['schemas']['HermesDashboardAuthMode'];
export type HermesDashboardCapabilities = components['schemas']['HermesDashboardCapabilitiesDTO'];
export type HermesMirroredSkill = components['schemas']['HermesMirroredSkillDTO'];
export type HermesMirroredSkillsResponse = components['schemas']['HermesMirroredSkillsResponse'];
export type HermesMirroredJob = components['schemas']['HermesMirroredJobDTO'];
export type HermesMirroredJobsResponse = components['schemas']['HermesMirroredJobsResponse'];
export type HermesMirroredJobsSource = components['schemas']['HermesMirroredJobsSource'];
export type HermesVaultImportResult = components['schemas']['HermesVaultImportResultDTO'];
export type HermesVaultCreateResult = components['schemas']['HermesVaultCreateResultDTO'];
export type HermesSessionsImportResult = components['schemas']['HermesSessionsImportResultDTO'];
export type HermesCompileJobInstallResult =
	components['schemas']['HermesCompileJobInstallResultDTO'];

/** The slice of `ApiClient` this module needs; tests pass a fake. */
export interface HermesMirrorApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

const BASE = '/v1/hermes/mirror';

export const hermesMirrorPaths = {
	status: () => `${BASE}/status`,
	sync: () => `${BASE}/sync`,
	skills: () => `${BASE}/skills`,
	skill: (name: string) => `${BASE}/skills/${encodeURIComponent(name)}`,
	jobs: () => `${BASE}/jobs`,
	installCompileJob: () => `${BASE}/jobs/install-compile`,
	importVault: () => `${BASE}/vault/import`,
	createVault: () => `${BASE}/vault/create`,
	importSessions: () => `${BASE}/vault/import-sessions`
} as const;

export function getMirrorStatus(api: HermesMirrorApi): Promise<HermesMirrorStatus> {
	return api.request<HermesMirrorStatus>(hermesMirrorPaths.status());
}

/** Omitting `scope` syncs skills, jobs and vault detection together. */
export function syncMirror(
	api: HermesMirrorApi,
	scope?: HermesMirrorSyncScope[]
): Promise<HermesMirrorStatus> {
	return api.request<HermesMirrorStatus>(hermesMirrorPaths.sync(), {
		method: 'POST',
		bodyEncoding: 'json',
		body: scope && scope.length > 0 ? { scope } : {}
	});
}

export async function listMirroredSkills(api: HermesMirrorApi): Promise<HermesMirroredSkill[]> {
	const response = await api.request<HermesMirroredSkillsResponse>(hermesMirrorPaths.skills());
	return response.skills ?? [];
}

export function setMirroredSkillEnabled(
	api: HermesMirrorApi,
	name: string,
	enabled: boolean
): Promise<HermesMirroredSkill> {
	return api.request<HermesMirroredSkill>(hermesMirrorPaths.skill(name), {
		method: 'PUT',
		bodyEncoding: 'json',
		body: { enabled }
	});
}

export function listMirroredJobs(api: HermesMirrorApi): Promise<HermesMirroredJobsResponse> {
	return api.request<HermesMirroredJobsResponse>(hermesMirrorPaths.jobs());
}

export function installCompileJob(api: HermesMirrorApi): Promise<HermesCompileJobInstallResult> {
	return api.request<HermesCompileJobInstallResult>(hermesMirrorPaths.installCompileJob(), {
		method: 'POST'
	});
}

/** `vaultPath` overrides detection; blank means "detect it for me". */
export function importHermesVault(
	api: HermesMirrorApi,
	vaultPath?: string
): Promise<HermesVaultImportResult> {
	const trimmed = vaultPath?.trim() ?? '';
	return api.request<HermesVaultImportResult>(hermesMirrorPaths.importVault(), {
		method: 'POST',
		bodyEncoding: 'json',
		body: trimmed.length > 0 ? { vaultPath: trimmed } : {}
	});
}

export function createHermesVault(api: HermesMirrorApi): Promise<HermesVaultCreateResult> {
	return api.request<HermesVaultCreateResult>(hermesMirrorPaths.createVault(), {
		method: 'POST'
	});
}

export function importHermesSessions(api: HermesMirrorApi): Promise<HermesSessionsImportResult> {
	return api.request<HermesSessionsImportResult>(hermesMirrorPaths.importSessions(), {
		method: 'POST'
	});
}

/* ------------------------------------------------------------- errors --- */

/**
 * The one fix for a dashboard that answers with its sign-in page instead of
 * accepting the token. Shown in the status card and repeated in error copy.
 */
export const HERMES_DASHBOARD_FIX_HINT =
	'Hermes only accepts the dashboard token when the dashboard listens on loopback (127.0.0.1). Bind it there and expose it through your own TLS reverse proxy or tunnel, then test the connection again.';

const MIRROR_ERROR_COPY: Record<string, string> = {
	hermes_dashboard_auth_mode_unsupported: `Your Hermes dashboard is behind its sign-in page, so LuminaVault cannot drive it. ${HERMES_DASHBOARD_FIX_HINT}`,
	hermes_dashboard_unauthorized:
		'Hermes rejected the dashboard token. Update it under Connected Hermes and try again.',
	hermes_dashboard_unreachable:
		'LuminaVault could not reach your Hermes dashboard. Check that Hermes is running and that the URL is reachable from the LuminaVault server.',
	hermes_vault_not_found:
		'No knowledge vault was found on your Hermes. Create one, or enter the path to an existing vault.',
	hermes_mirror_busy: 'A sync is already running. Wait for it to finish, then try again.',
	hermes_mirror_invalid_path:
		'That path was rejected. Enter an absolute path on the Hermes host without “..” segments.',
	hermes_mirror_not_configured: 'No Hermes is linked. Connect your own Hermes first.',
	hermes_mirror_unsupported: 'Your Hermes does not support this action.',
	hermes_mirror_not_found: 'Hermes reported that item as missing.',
	hermes_mirror_body_too_large:
		'Hermes returned more data than LuminaVault accepts in one request. Try a smaller vault path.',
	hermes_mirror_upstream_error: 'Hermes answered with an error. Try again in a moment.',
	hermes_mirror_invalid_response:
		'Hermes answered with something LuminaVault could not read. Check the Hermes version and try again.',
	hermes_skill_runs_on_hermes: 'This skill runs on your Hermes, not in LuminaVault.'
};

/** The stable code carried by a mirror error, or `null` for anything else. */
export function hermesMirrorErrorCode(error: unknown): string | null {
	const message = readHttpErrorMessage(error)?.trim();
	if (!message) return null;
	return message in MIRROR_ERROR_COPY ? message : null;
}

/**
 * User-facing copy for any error thrown by the functions above. Known mirror
 * codes get their action-oriented sentence; everything else falls through to
 * the shared settings formatter with `fallback`.
 */
export function describeHermesMirrorError(error: unknown, fallback: string): string {
	const code = hermesMirrorErrorCode(error);
	if (code) return MIRROR_ERROR_COPY[code];
	return formatSettingsError(error, fallback);
}

/** True when the dashboard probe says the mirror cannot write to Hermes. */
export function dashboardBlocked(dashboard: HermesDashboardCapabilities | undefined): boolean {
	if (!dashboard) return false;
	return dashboard.authMode !== 'bearer' || !dashboard.reachable;
}
