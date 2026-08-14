export type SetupPreset = 'claude' | 'codex' | 'hermes' | 'anything';

export const SETUP_PRESETS: { id: SetupPreset; label: string }[] = [
	{ id: 'claude', label: 'Claude' },
	{ id: 'codex', label: 'Codex' },
	{ id: 'hermes', label: 'Hermes' },
	{ id: 'anything', label: 'Anything' }
];

const PREAMBLE =
	'Set this up for me on this LuminaVault account. Hermes is the backend. Confirm when it is ready.';

export function setupPrompt(preset: SetupPreset, custom = ''): string {
	switch (preset) {
		case 'claude':
			return `${PREAMBLE}

Connect Claude Code so I can use it from this vault.
1. Check whether the Claude Code CLI or skill is already available.
2. If not, install or add the official skill the way Hermes expects.
3. Authenticate if needed and verify a simple ping works.
4. Tell me what I can ask you to do next.`;
		case 'codex':
			return `${PREAMBLE}

Connect Codex / the OpenAI coding agent so I can use it from this vault.
1. Check whether Codex CLI or the matching skill is already available.
2. If not, install or add it the way Hermes expects.
3. Authenticate if needed and verify a simple ping works.
4. Tell me what I can ask you to do next.`;
		case 'hermes':
			return `${PREAMBLE}

Connect or verify Hermes for this account.
1. Check whether a Hermes gateway is already configured and reachable.
2. If not, walk me through managed vs bring-your-own and apply the config.
3. Confirm chat, skills, cron, and tools are visible.
4. Tell me what I can ask you to do next.`;
		case 'anything': {
			const request = custom.trim() || 'the integration I describe next';
			return `${PREAMBLE}

${request}

1. Figure out what needs to be installed, configured, or authenticated.
2. Do the setup you can do yourself, and ask me only for secrets or logins you cannot complete.
3. Verify it works, then tell me how to use it.`;
		}
	}
}
