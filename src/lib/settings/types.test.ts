import { describe, expect, it } from 'vitest';
import { providerChoices, visibleConnections, type ConnectionSummaryDTO } from './types';

const ids = (current: Parameters<typeof providerChoices>[0]) =>
	providerChoices(current).map((choice) => choice.id);

describe('providerChoices', () => {
	it('offers the supported providers only', () => {
		expect(ids('anthropic')).toEqual(['anthropic', 'openai', 'gemini']);
	});

	it('keeps a provider the user already saved, so a save cannot swap it', () => {
		expect(ids('openRouter')).toEqual(['anthropic', 'openai', 'openRouter', 'gemini']);
	});
});

describe('visibleConnections', () => {
	const row = (
		id: string,
		kind: ConnectionSummaryDTO['kind'],
		health: ConnectionSummaryDTO['health'],
		extra: Partial<ConnectionSummaryDTO> = {}
	): ConnectionSummaryDTO => ({ id, kind, title: id, health, ...extra });

	it('drops Hermes, gateways and providers nobody can set up here', () => {
		const shown = visibleConnections([
			row('server:api', 'server', 'connected'),
			row('hermes:managed', 'hermes_server', 'connected'),
			row('gateway:telegram', 'hermes_gateway', 'needs_setup'),
			row('nous:portal', 'nous', 'needs_setup'),
			row('linked:xai', 'linked_account', 'needs_setup'),
			row('provider:nvidia', 'llm_provider', 'needs_setup', { providerID: 'nvidia' }),
			row('provider:gemini', 'llm_provider', 'needs_setup', { providerID: 'gemini' }),
			row('calendar:google', 'calendar', 'needs_setup')
		]);
		expect(shown.map((c) => c.id)).toEqual(['server:api', 'provider:gemini', 'calendar:google']);
	});

	it('keeps a provider the user connected, whichever it is', () => {
		const xai = row('provider:xai', 'llm_provider', 'error', { providerID: 'xai' });
		expect(visibleConnections([xai])).toEqual([xai]);
	});
});
