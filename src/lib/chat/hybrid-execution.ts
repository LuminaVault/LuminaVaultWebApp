export type HybridExecutionProfile = 'private' | 'balanced' | 'quality';
export type LocalEndpointKind = 'ollama' | 'lm_studio' | 'mlx_server' | 'openai_compatible';

export interface LocalEndpointConfiguration {
	kind: LocalEndpointKind;
	baseUrl: string;
	model: string;
	apiKey?: string;
}

export function chooseExecution(
	profile: HybridExecutionProfile,
	localAvailable: boolean,
	cloudAvailable: boolean,
	requiresCloudTool = false
): 'local' | 'cloud' | 'unavailable' {
	if (profile === 'private') return localAvailable && !requiresCloudTool ? 'local' : 'unavailable';
	if (profile === 'balanced') return localAvailable && !requiresCloudTool ? 'local' : cloudAvailable ? 'cloud' : 'unavailable';
	return cloudAvailable ? 'cloud' : localAvailable ? 'local' : 'unavailable';
}

export async function localEndpointAvailable(configuration: LocalEndpointConfiguration): Promise<boolean> {
	try {
		const path = configuration.kind === 'ollama' ? '/api/tags' : '/v1/models';
		const response = await fetch(new URL(path, normalizedBase(configuration.baseUrl)), {
			headers: authorizationHeaders(configuration),
			signal: AbortSignal.timeout(3000)
		});
		return response.ok;
	} catch {
		return false;
	}
}

export async function streamLocalChat(
	configuration: LocalEndpointConfiguration,
	messages: Array<{ role: string; content: string }>,
	onToken: (token: string) => void,
	signal?: AbortSignal
): Promise<void> {
	const ollama = configuration.kind === 'ollama';
	const response = await fetch(
		new URL(ollama ? '/api/chat' : '/v1/chat/completions', normalizedBase(configuration.baseUrl)),
		{
			method: 'POST',
			headers: { 'content-type': 'application/json', ...authorizationHeaders(configuration) },
			body: JSON.stringify({ model: configuration.model, messages, stream: true }),
			signal
		}
	);
	if (!response.ok || !response.body) throw new Error(`Local model returned HTTP ${response.status}.`);
	const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
	let carry = '';
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		carry += value;
		const lines = carry.split('\n');
		carry = lines.pop() ?? '';
		for (const raw of lines) {
			const line = raw.startsWith('data:') ? raw.slice(5).trim() : raw.trim();
			if (!line || line === '[DONE]') continue;
			const event = JSON.parse(line) as Record<string, unknown>;
			const token = ollama
				? ((event.message as { content?: string } | undefined)?.content ?? '')
				: (((event.choices as Array<{ delta?: { content?: string } }> | undefined)?.[0]?.delta?.content) ?? '');
			if (token) onToken(token);
		}
	}
}

function normalizedBase(raw: string): string {
	const url = new URL(raw);
	if (url.username || url.password) throw new Error('Credentials are not allowed in endpoint URLs.');
	if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Local endpoint must use HTTP or HTTPS.');
	return url.toString();
}

function authorizationHeaders(configuration: LocalEndpointConfiguration): Record<string, string> {
	return configuration.apiKey ? { authorization: `Bearer ${configuration.apiKey}` } : {};
}
