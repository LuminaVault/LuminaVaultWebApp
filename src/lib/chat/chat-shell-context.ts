/**
 * What the chat layout lends the pages under it.
 *
 * The conversation sheet belongs to the layout — it outlives page changes —
 * but the button that opens it now sits in `MuseHeader`, which each page
 * renders over its own thread (so "New chat" can reach that page's view
 * model). This is the one thing that has to cross that boundary.
 */
import { createContext } from 'svelte';

export interface ChatShell {
	openConversations: () => void;
}

export const [getChatShell, setChatShell] = createContext<ChatShell>();
