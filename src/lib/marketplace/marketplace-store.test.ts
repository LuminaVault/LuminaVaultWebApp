import { describe, expect, it } from 'vitest';
import { listedPlugins } from './marketplace-store.svelte.js';

describe('listedPlugins', () => {
	const plugins = [{ slug: 'byok-embeddings' }, { slug: 'readwise' }];

	it('leaves out the embeddings key plugin while embeddings are off', () => {
		expect(listedPlugins(plugins, [])).toEqual([{ slug: 'readwise' }]);
	});

	it('keeps it for someone who installed it, so they can remove it', () => {
		expect(listedPlugins(plugins, [{ pluginSlug: 'byok-embeddings' }])).toEqual(plugins);
	});
});
