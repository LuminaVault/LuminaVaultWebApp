<script lang="ts">
	import type { ProviderFallbackNoticeDTO } from '#lib/chat/types.js';

	let { notice }: { notice: ProviderFallbackNoticeDTO } = $props();
</script>

<div
	class="border-amber-500/40 bg-amber-500/10 text-amber-100 rounded-xl border px-4 py-3 text-sm"
	role="status"
>
	{notice.userMessage}
</div>
