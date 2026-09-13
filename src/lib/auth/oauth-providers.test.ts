import { describe, expect, it } from 'vitest';
import { configuredProviders } from './oauth-providers';

describe('configuredProviders', () => {
	it('offers nothing when neither client id is set', () => {
		expect(configuredProviders({})).toEqual([]);
	});

	it('offers only the providers that have a client id', () => {
		expect(configuredProviders({ PUBLIC_GOOGLE_CLIENT_ID: 'g-123' })).toEqual([
			{ provider: 'google', clientId: 'g-123' }
		]);
		expect(configuredProviders({ PUBLIC_APPLE_SERVICES_ID: 'com.example.web' })).toEqual([
			{ provider: 'apple', clientId: 'com.example.web' }
		]);
	});

	it('ignores blank and whitespace-only values', () => {
		expect(
			configuredProviders({ PUBLIC_GOOGLE_CLIENT_ID: '   ', PUBLIC_APPLE_SERVICES_ID: '' })
		).toEqual([]);
	});

	it('trims the value it hands to the SDK', () => {
		expect(configuredProviders({ PUBLIC_GOOGLE_CLIENT_ID: ' g-123 ' })).toEqual([
			{ provider: 'google', clientId: 'g-123' }
		]);
	});

	it('lists Google first — Apple is the one gated on console setup', () => {
		const providers = configuredProviders({
			PUBLIC_APPLE_SERVICES_ID: 'com.example.web',
			PUBLIC_GOOGLE_CLIENT_ID: 'g-123'
		});
		expect(providers.map((p) => p.provider)).toEqual(['google', 'apple']);
	});
});
