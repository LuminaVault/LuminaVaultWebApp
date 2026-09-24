<script lang="ts">
	import { onMount } from 'svelte';
	import { PUBLIC_APPLE_SERVICES_ID, PUBLIC_GOOGLE_CLIENT_ID } from '$app/env/public';
	import {
		APPLE_SDK_SRC,
		GOOGLE_SDK_SRC,
		configuredProviders,
		loadScriptOnce,
		type OAuthProviderName
	} from '#lib/auth/oauth-providers.js';
	import { session } from '#lib/stores/session.svelte.js';

	type Props = {
		/** Called once the exchange has signed the session in. */
		onSignedIn: (provider: OAuthProviderName) => void | Promise<void>;
	};

	let { onSignedIn }: Props = $props();

	const providers = configuredProviders({ PUBLIC_GOOGLE_CLIENT_ID, PUBLIC_APPLE_SERVICES_ID });
	const google = $derived(providers.find((p) => p.provider === 'google'));
	const apple = $derived(providers.find((p) => p.provider === 'apple'));

	let googleButton = $state<HTMLDivElement | null>(null);
	let error = $state<string | null>(null);
	let busy = $state(false);

	/**
	 * Minimal shapes for the two SDKs. Typing only what is called keeps this
	 * honest about the surface actually depended on.
	 */
	type GoogleIdentity = {
		accounts: {
			id: {
				initialize(config: {
					client_id: string;
					callback: (response: { credential?: string }) => void;
				}): void;
				renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
			};
		};
	};
	type AppleIdentity = {
		auth: {
			init(config: {
				clientId: string;
				scope: string;
				redirectURI: string;
				usePopup: boolean;
			}): void;
			signIn(): Promise<{ authorization?: { id_token?: string } }>;
		};
	};

	async function exchange(provider: OAuthProviderName, idToken: string) {
		busy = true;
		error = null;
		try {
			await session.signInWithOAuth(provider, idToken);
			await onSignedIn(provider);
		} catch (e) {
			error = session.formatError(e);
		} finally {
			busy = false;
		}
	}

	async function setUpGoogle(clientId: string, target: HTMLDivElement) {
		await loadScriptOnce(GOOGLE_SDK_SRC);
		const identity = (globalThis as { google?: GoogleIdentity }).google;
		if (!identity) throw new Error('Google sign-in is unavailable.');
		identity.accounts.id.initialize({
			client_id: clientId,
			callback: (response) => {
				// No credential means the user dismissed the prompt — not an error.
				if (response.credential) void exchange('google', response.credential);
			}
		});
		identity.accounts.id.renderButton(target, {
			theme: 'filled_black',
			size: 'large',
			text: 'continue_with',
			shape: 'pill',
			width: 320
		});
	}

	async function signInWithApple(clientId: string) {
		busy = true;
		error = null;
		try {
			await loadScriptOnce(APPLE_SDK_SRC);
			const identity = (globalThis as { AppleID?: AppleIdentity }).AppleID;
			if (!identity) throw new Error('Sign in with Apple is unavailable.');
			identity.auth.init({
				clientId,
				scope: 'name email',
				// The page the button sits on, not a fixed path. With `usePopup`
				// Apple switches `response_mode` to `web_message` and answers by
				// postMessage rather than posting to this URL — but it still
				// requires the *parent window's* URL to match a return URL
				// registered on the Services ID. Hard-coding /login meant the
				// button silently failed to post back from /register.
				//
				// Every page that mounts this must therefore be registered in the
				// Apple Developer console: /login and /register today.
				redirectURI: `${window.location.origin}${window.location.pathname}`,
				usePopup: true
			});
			const result = await identity.auth.signIn();
			const idToken = result.authorization?.id_token;
			if (!idToken) throw new Error('Apple did not return an identity token.');
			await session.signInWithOAuth('apple', idToken);
			await onSignedIn('apple');
		} catch (e) {
			// A closed popup rejects too; say something recoverable either way.
			error = session.formatError(e);
		} finally {
			busy = false;
		}
	}

	onMount(() => {
		const clientId = google?.clientId;
		const target = googleButton;
		if (!clientId || !target) return;
		setUpGoogle(clientId, target).catch(() => {
			error = 'Google sign-in could not load.';
		});
	});
</script>

{#if providers.length > 0}
	<div class="flex flex-col gap-3">
		<div class="flex items-center gap-3">
			<div class="bg-border h-px flex-1"></div>
			<span class="text-muted-foreground text-xs uppercase">or</span>
			<div class="bg-border h-px flex-1"></div>
		</div>

		{#if google}
			<div class="flex justify-center" bind:this={googleButton}></div>
		{/if}

		{#if apple}
			<button
				type="button"
				class="border-border bg-foreground text-background flex h-11 w-full items-center justify-center gap-2 rounded-full border text-sm font-medium disabled:opacity-60"
				disabled={busy}
				onclick={() => void signInWithApple(apple.clientId)}
			>
				<svg viewBox="0 0 384 512" class="size-4" fill="currentColor" aria-hidden="true">
					<path
						d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"
					/>
				</svg>
				Continue with Apple
			</button>
		{/if}

		{#if error}
			<p class="text-destructive text-center text-sm" role="alert">{error}</p>
		{/if}
	</div>
{/if}
