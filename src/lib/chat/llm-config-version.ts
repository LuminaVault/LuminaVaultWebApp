const STORAGE_KEY = 'lv.llmConfigVersion';

export function readLlmConfigVersion(): number {
	if (typeof localStorage === 'undefined') return 0;
	const raw = localStorage.getItem(STORAGE_KEY);
	const parsed = raw ? Number(raw) : 0;
	return Number.isFinite(parsed) ? parsed : 0;
}

/** Called from Settings (Phase 1F) when LLM preferences change. */
export function bumpLlmConfigVersion(): number {
	const next = readLlmConfigVersion() + 1;
	if (typeof localStorage !== 'undefined') {
		localStorage.setItem(STORAGE_KEY, String(next));
	}
	return next;
}
