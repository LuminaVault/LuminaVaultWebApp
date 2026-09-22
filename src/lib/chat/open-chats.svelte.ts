/**
 * The app's one set of open chat tabs. Separate from `chat-tabs.svelte.ts` so
 * that file stays free of the view model and its session import, and its
 * tests can run against a fake.
 */
import { ChatTabs } from './chat-tabs.svelte';
import type { ChatViewModel } from './chat-view-model.svelte';

export const openChats = new ChatTabs<ChatViewModel>();
