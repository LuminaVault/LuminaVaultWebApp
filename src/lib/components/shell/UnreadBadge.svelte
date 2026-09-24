<script lang="ts">
	/**
	 * The count of proactive messages Hermie posted since this browser last
	 * looked (see `chatUnread` in `#lib/shell/status.svelte.js`).
	 *
	 * The digits are decoration; the sentence is what assistive tech reads, so
	 * a link carrying this is announced as "Chat 1 new message from Hermie"
	 * rather than a bare "Chat 1". Uses the Muse user-bubble blue, which carries white
	 * text above 4.5:1 in both themes (the brighter `--lv-secondary` does not).
	 */
	import { unreadBadgeText, unreadLabel } from '#lib/chat/unread.js';

	let {
		count,
		decorative = false,
		class: className = ''
	}: {
		count: number;
		/** Draw the digits only, for a spot where the sentence would be read
		 *  before the label it belongs to; the caller places `unreadLabel`. */
		decorative?: boolean;
		class?: string;
	} = $props();
</script>

{#if count > 0}
	<span
		class="bg-muse-user-bubble text-muse-user-text inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums {className}"
		data-testid="unread-badge"
		><span aria-hidden="true">{unreadBadgeText(count)}</span>{#if !decorative}<span class="sr-only"
				>{unreadLabel(count)}</span
			>{/if}</span
	>
{/if}
