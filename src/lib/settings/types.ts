import { SHIPPED } from '#lib/shipped-features.js';
import type { components } from '#lib/types/generated/api.js';

export type ProviderID = components['schemas']['ProviderID'];
export type LLMBrainMode = components['schemas']['LLMBrainMode'];
export type LLMPreferencesGetResponse = components['schemas']['LLMPreferencesGetResponse'];
export type LLMPreferencesPutRequest = components['schemas']['LLMPreferencesPutRequest'];
export type ModelRouteDTO = components['schemas']['ModelRouteDTO'];
export type ProviderCredentialDTO = components['schemas']['ProviderCredentialDTO'];
export type HermesConfigGetResponse = components['schemas']['HermesConfigGetResponse'];
export type HermesGatewayCatalogEntry = components['schemas']['HermesGatewayCatalogEntry'];
export type HermesGatewayStatus = components['schemas']['HermesGatewayStatus'];
export type HermesGatewayApplyJobStatus = components['schemas']['HermesGatewayApplyJobStatus'];
export type HermesGatewayApplyStep = components['schemas']['HermesGatewayApplyStep'];
export type ChatPreferencesDTO = components['schemas']['ChatPreferencesDTO'];
export type ChatPreferencesGetResponse = components['schemas']['ChatPreferencesGetResponse'];
export type ConnectionSummaryDTO = components['schemas']['ConnectionSummaryDTO'];
export type ConnectionsSummaryResponse = components['schemas']['ConnectionsSummaryResponse'];
export type ConnectionHealth = components['schemas']['ConnectionHealth'];
export type ConnectionTestResultDTO = components['schemas']['ConnectionTestResultDTO'];
export type ConnectionsTestAllResponse = components['schemas']['ConnectionsTestAllResponse'];
export type ConnectionDiagnosticEventDTO = components['schemas']['ConnectionDiagnosticEventDTO'];
export type ConnectionDiagnosticEventsResponse =
	components['schemas']['ConnectionDiagnosticEventsResponse'];

export const PROVIDER_OPTIONS: { id: ProviderID; label: string }[] = [
	{ id: 'anthropic', label: 'Anthropic' },
	{ id: 'openai', label: 'OpenAI' },
	{ id: 'openRouter', label: 'OpenRouter' },
	{ id: 'gemini', label: 'Google Gemini' },
	{ id: 'xai', label: 'xAI' },
	{ id: 'nvidia', label: 'NVIDIA' },
	{ id: 'nous', label: 'Nous' },
	{ id: 'ollama', label: 'Ollama' },
	{ id: 'custom', label: 'Custom (OpenAI-compatible)' }
];

/**
 * The providers a user can bring a key for. The server can talk to all of
 * `PROVIDER_OPTIONS`; these are the ones we support.
 */
const OFFERED_PROVIDERS: ReadonlySet<ProviderID> = new Set(['anthropic', 'openai', 'gemini']);

export function isOfferedProvider(id: ProviderID): boolean {
	return OFFERED_PROVIDERS.has(id);
}

/**
 * The choices for a provider picker: the offered ones, plus whatever the user
 * already saved. Without `current` the select would show a different provider
 * from the stored one, and the next save would quietly switch to it.
 */
export function providerChoices(current: ProviderID): { id: ProviderID; label: string }[] {
	return PROVIDER_OPTIONS.filter(({ id }) => isOfferedProvider(id) || id === current);
}

export function providerNeedsHostURL(id: ProviderID): boolean {
	return id === 'ollama' || id === 'custom';
}

export function providerNeedsApiKey(id: ProviderID): boolean {
	return id !== 'ollama';
}

export function providerLabel(id: ProviderID): string {
	return PROVIDER_OPTIONS.find((p) => p.id === id)?.label ?? id;
}

export function gatewayStatusLabel(status: HermesGatewayStatus): string {
	switch (status) {
		case 'not_configured':
			return 'Off';
		case 'configured':
			return 'Configured';
		case 'verified':
			return 'Verified';
		case 'error':
			return 'Error';
	}
}

export function gatewayStatusClass(status: HermesGatewayStatus): string {
	switch (status) {
		case 'verified':
			return 'border-green-500/40 bg-green-500/10 text-green-300';
		case 'configured':
			return 'border-blue-500/40 bg-blue-500/10 text-blue-300';
		case 'error':
			return 'border-red-500/40 bg-red-500/10 text-red-300';
		default:
			return 'border-border text-muted-foreground';
	}
}

/**
 * The connections worth listing. The server reports every one it knows,
 * including a managed Hermes it always calls connected and the gateways and
 * providers this product does not offer. Something the user did set up stays.
 */
export function visibleConnections(connections: ConnectionSummaryDTO[]): ConnectionSummaryDTO[] {
	return connections.filter((connection) => {
		const unset = connection.health === 'needs_setup';
		switch (connection.kind) {
			case 'hermes_server':
				return SHIPPED.bringYourOwnHermes;
			case 'hermes_gateway':
				return SHIPPED.messagingGateways;
			case 'llm_provider':
				return !unset || !connection.providerID || isOfferedProvider(connection.providerID);
			case 'nous':
			case 'linked_account':
				// Nous and xAI sign-in both need Docker beside the API.
				return !unset;
			default:
				return true;
		}
	});
}

export function connectionHealthLabel(health: ConnectionHealth): string {
	switch (health) {
		case 'connected':
			return 'Connected';
		case 'needs_setup':
			return 'Needs setup';
		case 'degraded':
			return 'Check';
		case 'error':
			return 'Error';
		case 'testing':
			return 'Testing';
		case 'unknown':
			return 'Unknown';
	}
}

/**
 * Palette-token text color for glowing status dots (.lv-status-lumen reads
 * currentColor). Cyan = alive, amber = degraded, destructive = error.
 */
export function connectionHealthTone(health: ConnectionHealth): string {
	switch (health) {
		case 'connected':
			return 'text-primary';
		case 'needs_setup':
			return 'text-muted-foreground';
		case 'degraded':
			return 'text-accent';
		case 'error':
			return 'text-destructive';
		case 'testing':
			return 'text-secondary';
		case 'unknown':
			return 'text-muted-foreground';
	}
}

export function connectionHealthClass(health: ConnectionHealth): string {
	switch (health) {
		case 'connected':
			return 'border-green-500/40 bg-green-500/10 text-green-300';
		case 'needs_setup':
			return 'border-border bg-muted/30 text-muted-foreground';
		case 'degraded':
			return 'border-amber-500/40 bg-amber-500/10 text-amber-300';
		case 'error':
			return 'border-red-500/40 bg-red-500/10 text-red-300';
		case 'testing':
			return 'border-blue-500/40 bg-blue-500/10 text-blue-300';
		case 'unknown':
			return 'border-border bg-muted/30 text-muted-foreground';
	}
}
